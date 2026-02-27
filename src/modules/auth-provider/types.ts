/**
 * User information extracted from the authentication provider
 */
export interface AuthProviderUser {
  id: string
  email: string
  firstName?: string
  lastName?: string
  metadata?: Record<string, any>
}

/**
 * Result of token verification
 */
export interface TokenVerificationResult {
  user: AuthProviderUser
  isValid: boolean
}

/**
 * Interface for authentication provider implementations
 * This abstraction allows easy migration between different auth providers
 */
export interface AuthProvider {
  /**
   * Verify an authentication token and extract user information
   */
  verifyToken(token: string): Promise<TokenVerificationResult>

  /**
   * Get the provider name (e.g., "supabase", "auth0", etc.)
   */
  getProviderName(): string
}
