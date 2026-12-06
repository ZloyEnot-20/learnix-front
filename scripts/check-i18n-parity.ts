import { assertDictionaryParity } from "../lib/i18n/dictionaries"

const missing = assertDictionaryParity()
console.log("missing", missing.length)
if (missing.length) {
  console.log(missing.slice(0, 80).join("\n"))
  process.exit(1)
}
