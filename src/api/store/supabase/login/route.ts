import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import jwt from "jsonwebtoken";
import { createClient } from "@supabase/supabase-js";
import { createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows";

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { supabaseToken } = (req.body || {}) as {
    supabaseToken?: string;
  };

  if (!supabaseToken) {
    res.status(400).json({ message: "supabaseToken is required" });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_AUTH_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    res.status(500).json({
      message:
        "SUPABASE_AUTH_URL or SUPABASE_SERVICE_ROLE_KEY is not configured on the server",
    });
    return;
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  const { data, error } = await supabase.auth.getUser(supabaseToken);

  if (error || !data.user) {
    res.status(401).json({ message: "Invalid Supabase token" });
    return;
  }

  const email = data.user.email;
  const supabaseUserId = data.user.id;

  if (!email) {
    res
      .status(400)
      .json({ message: "Supabase user does not have an email address" });
    return;
  }

  const authModule = req.scope.resolve(Modules.AUTH);
  const customerModule = req.scope.resolve(Modules.CUSTOMER);

  let customer;
  let authIdentityId: string | undefined;

  try {
    // First, check if a provider identity already exists for this Supabase user
    let existingProviderIdentities: any[] = [];
    try {
      const result = await authModule.listProviderIdentities({
        entity_id: supabaseUserId,
        provider: "supabase",
      });
      existingProviderIdentities = Array.isArray(result) ? result : [];
    } catch (err) {
      console.error("Error listing provider identities:", err);
      existingProviderIdentities = [];
    }

    let authIdentity;

    if (existingProviderIdentities.length > 0) {
      // Provider identity exists - get the auth identity
      const providerIdentity = existingProviderIdentities[0];
      if (!providerIdentity || !providerIdentity.auth_identity_id) {
        console.warn(
          "Provider identity missing auth_identity_id, creating new auth identity"
        );
      } else {
        try {
          const authIdentities = await authModule.listAuthIdentities({
            id: [providerIdentity.auth_identity_id],
          });

          if (
            authIdentities &&
            Array.isArray(authIdentities) &&
            authIdentities.length > 0 &&
            authIdentities[0]
          ) {
            authIdentity = authIdentities[0];
            authIdentityId = authIdentity.id;

            const customerId = authIdentity.app_metadata?.customer_id;

            if (customerId) {
              // Customer already linked to this auth identity
              const existingCustomers = await customerModule.listCustomers(
                { id: [customerId] },
                { take: 1 }
              );
              if (existingCustomers && existingCustomers.length > 0) {
                customer = existingCustomers[0];
              }
            } else {
              // Auth identity exists but not linked to customer - find or create customer
              const existingCustomers = await customerModule.listCustomers(
                { email },
                { take: 1 }
              );

              if (
                existingCustomers &&
                existingCustomers.length > 0 &&
                existingCustomers[0]
              ) {
                customer = existingCustomers[0];
                // Link the auth identity to the customer if not already linked
                // This will automatically set has_account: true in Medusa
                if (
                  customer &&
                  authIdentity &&
                  !authIdentity.app_metadata?.customer_id
                ) {
                  await authModule.updateAuthIdentities({
                    id: authIdentity.id,
                    app_metadata: {
                      customer_id: customer.id,
                    },
                  });
                }
              } else {
                // Always use workflow to create registered customer account
                if (!authIdentity) {
                  throw new Error(
                    "Auth identity is required to create customer account"
                  );
                }
                try {
                  const { result } = await createCustomerAccountWorkflow(
                    req.scope
                  ).run({
                    input: {
                      authIdentityId: authIdentity.id,
                      customerData: {
                        email,
                        first_name: data.user.user_metadata?.first_name,
                        last_name: data.user.user_metadata?.last_name,
                      },
                    },
                  });
                  if (!result) {
                    throw new Error("Workflow returned no result");
                  }
                  customer = result;
                } catch (workflowError: any) {
                  console.error("Workflow error:", workflowError);
                  // If workflow fails (e.g., customer already exists), try to find the customer
                  const fallbackCustomers = await customerModule.listCustomers(
                    { email },
                    { take: 1 }
                  );
                  if (fallbackCustomers && fallbackCustomers.length > 0) {
                    customer = fallbackCustomers[0];
                    // Link auth identity to existing customer
                    await authModule.updateAuthIdentities({
                      id: authIdentity.id,
                      app_metadata: {
                        customer_id: customer.id,
                      },
                    });
                  } else {
                    throw workflowError;
                  }
                }
              }
            }
          } else {
            console.warn("Auth identity not found for provider identity");
          }
        } catch (authIdentityError: any) {
          console.error("Error retrieving auth identity:", authIdentityError);
          // Continue to create new auth identity
        }
      }
    }

    if (!authIdentity) {
      // No auth identity exists - check if customer exists by email
      const existingCustomers = await customerModule.listCustomers(
        { email },
        { take: 1 }
      );

      if (
        existingCustomers &&
        existingCustomers.length > 0 &&
        existingCustomers[0]
      ) {
        // Customer exists but no auth identity - create one and link it
        customer = existingCustomers[0];

        const newAuthIdentity = await authModule.createAuthIdentities({
          provider_identities: [
            {
              provider: "supabase",
              entity_id: supabaseUserId,
              provider_metadata: {
                email,
                supabase_user_id: supabaseUserId,
              },
            },
          ],
          app_metadata: {
            customer_id: customer.id,
          },
        });

        if (!newAuthIdentity || !newAuthIdentity.id) {
          throw new Error("Failed to create auth identity");
        }

        authIdentityId = newAuthIdentity.id;
        // Linking auth identity via app_metadata.customer_id automatically sets has_account: true
      } else {
        // New customer - create auth identity first, then use workflow to create registered account
        const newAuthIdentity = await authModule.createAuthIdentities({
          provider_identities: [
            {
              provider: "supabase",
              entity_id: supabaseUserId,
              provider_metadata: {
                email,
                supabase_user_id: supabaseUserId,
              },
            },
          ],
        });

        if (!newAuthIdentity || !newAuthIdentity.id) {
          throw new Error("Failed to create auth identity");
        }

        authIdentityId = newAuthIdentity.id;

        // Use createCustomerAccountWorkflow to create a registered customer account
        try {
          const { result } = await createCustomerAccountWorkflow(req.scope).run(
            {
              input: {
                authIdentityId: newAuthIdentity.id,
                customerData: {
                  email,
                  first_name: data.user.user_metadata?.first_name,
                  last_name: data.user.user_metadata?.last_name,
                },
              },
            }
          );
          if (!result) {
            throw new Error("Workflow returned no result");
          }
          customer = result;
        } catch (workflowError: any) {
          console.error("Workflow error:", workflowError);
          // If workflow fails, try to find the customer
          const fallbackCustomers = await customerModule.listCustomers(
            { email },
            { take: 1 }
          );
          if (fallbackCustomers && fallbackCustomers.length > 0) {
            customer = fallbackCustomers[0];
            // Link auth identity to existing customer
            await authModule.updateAuthIdentities({
              id: newAuthIdentity.id,
              app_metadata: {
                customer_id: customer.id,
              },
            });
          } else {
            throw workflowError;
          }
        }
      }
    }
  } catch (error: any) {
    console.error("Supabase login error:", error);
    console.error("Error stack:", error.stack);
    res.status(500).json({
      message: "Failed to create or retrieve customer account",
      error: error.message,
      details: process.env.NODE_ENV === "development" ? error.stack : undefined,
    });
    return;
  }

  if (!customer) {
    res.status(500).json({ message: "Failed to create customer account" });
    return;
  }

  const configModule = req.scope.resolve("configModule");
  const jwtSecret = configModule.projectConfig.http.jwtSecret;

  const token = jwt.sign(
    {
      actor_id: customer.id,
      actor_type: "customer",
      auth_identity_id: authIdentityId,
    },
    jwtSecret,
    {
      expiresIn: "7d",
    }
  );

  res.json({ token });
}
