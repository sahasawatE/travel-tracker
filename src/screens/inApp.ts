/** The browser inside another app. Google refuses to sign anyone in there. */
export const inApp = /\bLine\//.test(navigator.userAgent) ? 'line' : /FBAN|FBAV|Instagram/.test(navigator.userAgent) ? 'other' : undefined
