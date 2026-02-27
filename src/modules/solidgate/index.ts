import SolidgateProviderService from "./service"
import {
  ModuleProvider,
  Modules,
} from "@medusajs/framework/utils"

export default ModuleProvider(Modules.PAYMENT, {
  services: [SolidgateProviderService], // list the service that we have
})