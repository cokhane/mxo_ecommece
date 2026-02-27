import { createClient } from "@supabase/supabase-js"
import { AuthProvider, AuthProviderUser, TokenVerificationResult } from "./types"

/**
 * Supabase authentication provider implementation
 */
export class SupabaseAuthProvider implements AuthProvider {
  private supabaseUrl: string
  private supabaseServiceKey: string
  private supabaseClient: ReturnType<typeof createClient>

  constructor() {
    this.supabaseUrl = process.env.SUPABASE_AUTH_URL || ""
    this.supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ""

    if (!this.supabaseUrl || !this.supabaseServiceKey) {
      throw new Error(
        "SUPABASE_AUTH_URL or SUPABASE_SERVICE_ROLE_KEY is not configured"
      )
    }

    this.supabaseClient = createClient(this.supabaseUrl, this.supabaseServiceKey)
  }

  async verifyToken(token: string): Promise<TokenVerificationResult> {
    const { data, error } = await this.supabaseClient.auth.getUser(token)

    if (error || !data.user) {
      return {
        user: {
          id: "",
          email: "",
        },
        isValid: false,
      }
    }

    const user = data.user

    if (!user.email) {
      throw new Error("User does not have an email address")
    }

    const authUser: AuthProviderUser = {
      id: user.id,
      email: user.email,
      firstName: user.user_metadata?.first_name,
      lastName: user.user_metadata?.last_name,
      metadata: user.user_metadata,
    }

    return {
      user: authUser,
      isValid: true,
    }
  }

  getProviderName(): string {
    return "supabase"
  }
}
