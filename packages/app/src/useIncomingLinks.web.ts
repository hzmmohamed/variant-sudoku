// Browsers have no share target here; links arrive as ?puzzle= / ?invite= / ?share=.
export const useIncomingLinks = (_onLink: (url: string) => void, _onFile?: (text: string) => void) => undefined
