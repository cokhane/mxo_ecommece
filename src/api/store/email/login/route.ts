import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import jwt from "jsonwebtoken"
import { getAuthProvider } from "../../../../modules/auth-provider"
import { CustomerAccountService } from "../../../../modules/customer-account/service"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { token } = (req.body || {}) as {
    token?: string
  }

  if (!token) {
    res.status(400).json({ message: "Authentication token is required" })
    return
  }

  try {
    // Get the authentication provider (currently Supabase, but can be swapped)
    const authProvider = getAuthProvider()

    // Verify the token with the auth provider
    const verificationResult = await authProvider.verifyToken(token)

    if (!verificationResult.isValid || !verificationResult.user) {
      res.status(401).json({ message: "Invalid authentication token" })
      return
    }

    const providerUser = verificationResult.user
    const providerName = authProvider.getProviderName()

    // Find or create customer account linked to the auth provider user
    const customerAccountService = new CustomerAccountService(req.scope)
    const { customer, authIdentityId } =
      await customerAccountService.findOrCreateCustomerAccount(
        providerUser,
        providerName
      )

    if (!customer) {
      res.status(500).json({ message: "Failed to create customer account" })
      return
    }

    // Generate Medusa JWT token
    const configModule = req.scope.resolve("configModule")
    const jwtSecret = configModule.projectConfig.http.jwtSecret

    const medusaToken = jwt.sign(
      {
        actor_id: customer.id,
        actor_type: "customer",
        auth_identity_id: authIdentityId,
      },
      jwtSecret,
      {
        expiresIn: "7d",
      }
    )

    res.json({ token: medusaToken })
  } catch (error: any) {
    console.error("Email login error:", error)
    console.error("Error stack:", error.stack)
    res.status(500).json({
      message: "Failed to authenticate user",
      error: error.message,
      details: process.env.NODE_ENV === "development" ? error.stack : undefined,
    })
  }
}
