import type { PrintRequest } from './printItems'
import { MANUAL_PRINT_ID } from './printItems'

/**
 * 共用 Print Server 是別人（Go）寫的，其他插件也接同一台，所以這裡只做
 * 最單純的事：把 PrintRequest POST 到 /print，讀回應。伺服器目前只有
 * POST /print 這一個路由，沒有 WebSocket、也沒有 /health，所以連線測試
 * 是送一個 id=dummy_id、items=[] 的空請求（伺服器對 dummy_id 不查重，
 * 這個空請求送過去只會被記一行 log，不會真的印出任何東西）。
 */

export interface PrintServerConfig {
  host: string
  port: number
  useTLS?: boolean
}

export interface PrintResult {
  status: 'done' | 'duplicate_skipped' | 'error'
  error?: string
}

const CONFIG_STORAGE_KEY = 'community_ops.print_server_config'

export async function loadPrintServerConfig(): Promise<PrintServerConfig | null> {
  const result = await chrome.storage.local.get(CONFIG_STORAGE_KEY)
  return (result[CONFIG_STORAGE_KEY] as PrintServerConfig | undefined) ?? null
}

export async function savePrintServerConfig(config: PrintServerConfig): Promise<void> {
  await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: config })
}

export async function clearPrintServerConfig(): Promise<void> {
  await chrome.storage.local.remove(CONFIG_STORAGE_KEY)
}

export function parseConfigFromUrl(rawUrl: string): PrintServerConfig {
  const url = new URL(rawUrl)
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80,
    useTLS: url.protocol === 'https:',
  }
}

export class PrintServerClient {
  private config: PrintServerConfig | null = null

  configure(config: PrintServerConfig) {
    this.config = config
  }

  isConfigured(): boolean {
    return this.config != null
  }

  private requireConfig(): PrintServerConfig {
    if (!this.config) {
      throw new Error('Print Server 尚未設定，請先在系統設定完成連線設定')
    }
    return this.config
  }

  private get httpBase(): string {
    const { host, port, useTLS } = this.requireConfig()
    const scheme = useTLS ? 'https' : 'http'
    return `${scheme}://${host}:${port}`
  }

  /** 送一個空的 dummy_id 請求測連線，伺服器只要能正確回應（不管 200 還是驗證錯誤）就算連得到 */
  async checkHealth(): Promise<boolean> {
    try {
      const result = await this.print({ id: MANUAL_PRINT_ID, items: [] })
      return result.status !== 'error'
    } catch {
      return false
    }
  }

  async print(request: PrintRequest): Promise<PrintResult> {
    let res: Response
    try {
      res = await fetch(`${this.httpBase}/print`, {
        method: 'POST',
        mode: 'cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      })
    } catch (err) {
      return { status: 'error', error: err instanceof Error ? err.message : String(err) }
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      return { status: 'error', error: text || `列印失敗 (${res.status})` }
    }

    const body = (await res.json().catch(() => ({}))) as { status?: string }
    if (body.status === 'duplicate_skipped') return { status: 'duplicate_skipped' }
    return { status: 'done' }
  }

  /** 對同一批 requests 依序送出（同一台實體印表機，不要並行搶著印） */
  async printAll(requests: PrintRequest[]): Promise<PrintResult[]> {
    const results: PrintResult[] = []
    for (const req of requests) {
      results.push(await this.print(req))
    }
    return results
  }
}

export const printServerClient = new PrintServerClient()
