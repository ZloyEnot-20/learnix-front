import { animationsCSS } from "@tamagui/config/animations-css"
import { defaultConfig } from "@tamagui/config/v6"
import { createTamagui } from "tamagui"

// CSS extras driver is required for draggable Toast / animated numbers on web.
const appConfig = createTamagui({
  ...defaultConfig,
  animations: animationsCSS,
})

export type AppConfig = typeof appConfig

declare module "tamagui" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TamaguiCustomConfig extends AppConfig {}
}

declare module "@tamagui/core" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TamaguiCustomConfig extends AppConfig {}
}

export default appConfig
