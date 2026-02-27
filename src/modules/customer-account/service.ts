import { Modules } from "@medusajs/framework/utils"
import { createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows"
import type { MedusaContainer } from "@medusajs/framework/types"
import { AuthProviderUser } from "../auth-provider/types"

/**
 * Service for managing customer accounts and authentication identities
 */
export class CustomerAccountService {
  private authModule: any
  private customerModule: any
  private container: MedusaContainer

  constructor(container: MedusaContainer) {
    this.container = container
    this.authModule = container.resolve(Modules.AUTH)
    this.customerModule = container.resolve(Modules.CUSTOMER)
  }

  /**
   * Find or create a customer account linked to an authentication provider user
   */
  async findOrCreateCustomerAccount(
    providerUser: AuthProviderUser,
    providerName: string
  ): Promise<{ customer: any; authIdentityId: string }> {
    let customer
    let authIdentityId: string | undefined

    // First, check if a provider identity already exists
    let existingProviderIdentities: any[] = []
    try {
      const result = await this.authModule.listProviderIdentities({
        entity_id: providerUser.id,
        provider: providerName,
      })
      existingProviderIdentities = Array.isArray(result) ? result : []
    } catch (err) {
      console.error("Error listing provider identities:", err)
      existingProviderIdentities = []
    }

    let authIdentity

    if (existingProviderIdentities.length > 0) {
      // Provider identity exists - get the auth identity
      const providerIdentity = existingProviderIdentities[0]
      if (!providerIdentity || !providerIdentity.auth_identity_id) {
        console.warn(
          "Provider identity missing auth_identity_id, creating new auth identity"
        )
      } else {
        try {
          const authIdentities = await this.authModule.listAuthIdentities({
            id: [providerIdentity.auth_identity_id],
          })

          if (
            authIdentities &&
            Array.isArray(authIdentities) &&
            authIdentities.length > 0 &&
            authIdentities[0]
          ) {
            authIdentity = authIdentities[0]
            authIdentityId = authIdentity.id

            const customerId = authIdentity.app_metadata?.customer_id

            if (customerId) {
              // Customer already linked to this auth identity
              const existingCustomers = await this.customerModule.listCustomers(
                { id: [customerId] },
                { take: 1 }
              )
              if (existingCustomers && existingCustomers.length > 0) {
                customer = existingCustomers[0]
              }
            } else {
              // Auth identity exists but not linked to customer - find or create customer
              customer = await this.findOrLinkCustomerByEmail(
                providerUser.email,
                authIdentity
              )
            }
          } else {
            console.warn("Auth identity not found for provider identity")
          }
        } catch (authIdentityError: any) {
          console.error("Error retrieving auth identity:", authIdentityError)
          // Continue to create new auth identity
        }
      }
    }

    if (!authIdentity) {
      // No auth identity exists - check if customer exists by email
      const existingCustomers = await this.customerModule.listCustomers(
        { email: providerUser.email },
        { take: 1 }
      )

      if (existingCustomers && existingCustomers.length > 0 && existingCustomers[0]) {
        // Customer exists but no auth identity - create one and link it
        customer = existingCustomers[0]

        const newAuthIdentity = await this.authModule.createAuthIdentities({
          provider_identities: [
            {
              provider: providerName,
              entity_id: providerUser.id,
              provider_metadata: {
                email: providerUser.email,
                [`${providerName}_user_id`]: providerUser.id,
              },
            },
          ],
          app_metadata: {
            customer_id: customer.id,
          },
        })

        if (!newAuthIdentity || !newAuthIdentity.id) {
          throw new Error("Failed to create auth identity")
        }

        authIdentityId = newAuthIdentity.id
      } else {
        // New customer - create auth identity first, then use workflow to create registered account
        const newAuthIdentity = await this.authModule.createAuthIdentities({
          provider_identities: [
            {
              provider: providerName,
              entity_id: providerUser.id,
              provider_metadata: {
                email: providerUser.email,
                [`${providerName}_user_id`]: providerUser.id,
              },
            },
          ],
        })

        if (!newAuthIdentity || !newAuthIdentity.id) {
          throw new Error("Failed to create auth identity")
        }

        authIdentityId = newAuthIdentity.id

        // Use createCustomerAccountWorkflow to create a registered customer account
        try {
          const { result } = await createCustomerAccountWorkflow(
            this.container
          ).run({
            input: {
              authIdentityId: newAuthIdentity.id,
              customerData: {
                email: providerUser.email,
                first_name: providerUser.firstName,
                last_name: providerUser.lastName,
              },
            },
          })
          if (!result) {
            throw new Error("Workflow returned no result")
          }
          customer = result
        } catch (workflowError: any) {
          console.error("Workflow error:", workflowError)
          // If workflow fails, try to find the customer
          const fallbackCustomers = await this.customerModule.listCustomers(
            { email: providerUser.email },
            { take: 1 }
          )
          if (fallbackCustomers && fallbackCustomers.length > 0) {
            customer = fallbackCustomers[0]
            // Link auth identity to existing customer
            await this.authModule.updateAuthIdentities({
              id: newAuthIdentity.id,
              app_metadata: {
                customer_id: customer.id,
              },
            })
          } else {
            throw workflowError
          }
        }
      }
    }

    if (!customer) {
      throw new Error("Failed to create customer account")
    }

    if (!authIdentityId) {
      throw new Error("Failed to get auth identity ID")
    }

    return { customer, authIdentityId }
  }

  /**
   * Find customer by email and link to auth identity if needed
   */
  private async findOrLinkCustomerByEmail(
    email: string,
    authIdentity: any
  ): Promise<any> {
    const existingCustomers = await this.customerModule.listCustomers(
      { email },
      { take: 1 }
    )

    if (existingCustomers && existingCustomers.length > 0 && existingCustomers[0]) {
      const customer = existingCustomers[0]
      // Link the auth identity to the customer if not already linked
      if (customer && authIdentity && !authIdentity.app_metadata?.customer_id) {
        await this.authModule.updateAuthIdentities({
          id: authIdentity.id,
          app_metadata: {
            customer_id: customer.id,
          },
        })
      }
      return customer
    } else {
      // Always use workflow to create registered customer account
      if (!authIdentity) {
        throw new Error("Auth identity is required to create customer account")
      }
      try {
        const { result } = await createCustomerAccountWorkflow(
          this.container
        ).run({
          input: {
            authIdentityId: authIdentity.id,
            customerData: {
              email,
            },
          },
        })
        if (!result) {
          throw new Error("Workflow returned no result")
        }
        return result
      } catch (workflowError: any) {
        console.error("Workflow error:", workflowError)
        // If workflow fails (e.g., customer already exists), try to find the customer
        const fallbackCustomers = await this.customerModule.listCustomers(
          { email },
          { take: 1 }
        )
        if (fallbackCustomers && fallbackCustomers.length > 0) {
          const customer = fallbackCustomers[0]
          // Link auth identity to existing customer
          await this.authModule.updateAuthIdentities({
            id: authIdentity.id,
            app_metadata: {
              customer_id: customer.id,
            },
          })
          return customer
        } else {
          throw workflowError
        }
      }
    }
  }
}
