import type { GlobalThemeOverrides } from 'naive-ui'

/**
 * 卡布奇諾主題
 *
 * 基礎六色是你給的：
 *   --capp-bg      #fdfaf7  背景／暖米色
 *   --capp-paper   #f4ece2  容器/紙張底色／淺咖啡色
 *   --capp-coffee  #6f4e37  主色調／深咖啡色
 *   --capp-milk    #d2b48c  次要色調／拿鐵色
 *   --capp-foam    #ffffff  強調色／奶泡白
 *   --capp-text    #4a3a30  文字色／深咖啡灰
 *
 * 語意色是延伸出來的，維持同一套暖色調、不引入紅綠：
 *   --capp-caramel      收入／正向強調（焦糖金）
 *   --capp-mocha-dark   hover/pressed 用的更深咖啡
 *   --capp-rust         錯誤/警示（帶焦感的赤陶色，不是純紅）
 *   --capp-cream-muted  停用/作廢用的洗淡背景
 *   --capp-border       邊框，比 milk 更淡
 *   --capp-shadow       陰影，深咖啡帶透明度
 */
export const cappuccino = {
  bg: '#fdfaf7',
  paper: '#f4ece2',
  coffee: '#6f4e37',
  milk: '#d2b48c',
  foam: '#ffffff',
  text: '#4a3a30',

  caramel: '#c68e17',
  mochaDark: '#4a3226',
  rust: '#a13d2c',
  creamMuted: '#e8ddd0',
  border: '#ddc9b4',
  shadow: 'rgba(74, 58, 48, 0.12)',
} as const

/** 單據/交易語意色，元件裡直接用這幾個 key 對應狀態 */
export const semanticColors = {
  income: cappuccino.caramel,
  expense: cappuccino.coffee,
  statusActivateBg: cappuccino.coffee,
  statusActivateText: cappuccino.foam,
  statusTurnInBg: cappuccino.milk,
  statusTurnInText: cappuccino.text,
  statusDeprecatedBg: cappuccino.creamMuted,
  statusDeprecatedText: cappuccino.text,
} as const

/** 注入到 :root 的 CSS variables，給非 Naive UI 元件（自訂 badge/卡片）直接用 var(--capp-xxx) */
export const cappuccinoCssVars = `
  --capp-bg: ${cappuccino.bg};
  --capp-paper: ${cappuccino.paper};
  --capp-coffee: ${cappuccino.coffee};
  --capp-milk: ${cappuccino.milk};
  --capp-foam: ${cappuccino.foam};
  --capp-text: ${cappuccino.text};
  --capp-caramel: ${cappuccino.caramel};
  --capp-mocha-dark: ${cappuccino.mochaDark};
  --capp-rust: ${cappuccino.rust};
  --capp-cream-muted: ${cappuccino.creamMuted};
  --capp-border: ${cappuccino.border};
  --capp-shadow: ${cappuccino.shadow};
`

/**
 * Naive UI 的 GlobalThemeOverrides。元件本身的大小（按鈕/輸入框用 size="large"）
 * 在各個 view 元件裡自己設定，這裡只負責顏色跟基礎字級（現場操作要求大字體，
 * 全域字級比 Naive UI 預設 14px 略調高）。
 */
export const cappuccinoThemeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: cappuccino.coffee,
    primaryColorHover: cappuccino.mochaDark,
    primaryColorPressed: cappuccino.mochaDark,
    primaryColorSuppl: cappuccino.coffee,

    textColorBase: cappuccino.text,
    textColor1: cappuccino.text,
    textColor2: cappuccino.text,
    textColor3: cappuccino.milk,

    bodyColor: cappuccino.bg,
    cardColor: cappuccino.paper,
    modalColor: cappuccino.paper,
    popoverColor: cappuccino.paper,
    tableColor: cappuccino.paper,
    inputColor: cappuccino.foam,

    borderColor: cappuccino.border,
    dividerColor: cappuccino.border,
    hoverColor: 'rgba(111, 78, 55, 0.08)',

    errorColor: cappuccino.rust,
    errorColorHover: '#b8503d',
    errorColorPressed: '#8a2f20',
    successColor: cappuccino.caramel,
    successColorHover: '#d99f2b',
    warningColor: cappuccino.milk,
    infoColor: cappuccino.coffee,

    fontSize: '15px',
    fontWeightStrong: '600',
    borderRadius: '10px',
  },
  Button: {
    textColorPrimary: cappuccino.foam,
    textColorHoverPrimary: cappuccino.foam,
    textColorPressedPrimary: cappuccino.foam,
  },
  Tabs: {
    tabTextColorActiveLine: cappuccino.coffee,
    barColor: cappuccino.coffee,
  },
  Tag: {
    textColor: cappuccino.text,
  },
}
