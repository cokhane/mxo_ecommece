import { SupabaseAuthProvider } from "./supabase"
import { AuthProvider } from "./types"

/**
 * Factory function to create an authentication provider instance
 * This can be easily extended to support other providers (Auth0, Firebase, etc.)
 */
export function createAuthProvider(): AuthProvider {
  const providerType = process.env.AUTH_PROVIDER || "supabase"

  switch (providerType) {
    case "supabase":
      return new SupabaseAuthProvider()
    // Add other providers here:
    // case "auth0":
    //   return new Auth0AuthProvider()
    // case "firebase":
    //   return new FirebaseAuthProvider()
    default:
      throw new Error(`Unsupported auth provider: ${providerType}`)
  }
}

/**
 * Get the current authentication provider instance
 */
export function getAuthProvider(): AuthProvider {
  return createAuthProvider()
}
