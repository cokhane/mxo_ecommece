import { SubscriberArgs, type SubscriberConfig } from "@medusajs/framework";
import { updatePayloadProductVariantsWorkflow } from "../workflows/update-payload-product-variants";

export default async function productVariantUpdatedHandler({
  event: { data },
  container,
}: SubscriberArgs<{
  id: string;
}>) {
  // Skip if Payload module is not configured
  if (!process.env.PAYLOAD_API_KEY) {
    return;
  }

  await updatePayloadProductVariantsWorkflow(container).run({
    input: {
      variant_ids: [data.id],
    },
  });
}

export const config: SubscriberConfig = {
  event: "product-variant.updated",
};
