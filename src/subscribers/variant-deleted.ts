import { SubscriberArgs, type SubscriberConfig } from "@medusajs/framework";
import { deletePayloadProductVariantsWorkflow } from "../workflows/delete-payload-product-variants";

export default async function productVariantDeletedHandler({
  event: { data },
  container,
}: SubscriberArgs<{
  id: string;
}>) {
  // Skip if Payload module is not configured
  if (!process.env.PAYLOAD_API_KEY) {
    return;
  }

  await deletePayloadProductVariantsWorkflow(container).run({
    input: {
      variant_ids: [data.id],
    },
  });
}

export const config: SubscriberConfig = {
  event: "product-variant.deleted",
};
