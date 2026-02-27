import { SubscriberArgs, type SubscriberConfig } from "@medusajs/framework";
import { deletePayloadProductsWorkflow } from "../workflows/delete-payload-products";

export default async function productDeletedHandler({
  event: { data },
  container,
}: SubscriberArgs<{
  id: string;
}>) {
  // Skip if Payload module is not configured
  if (!process.env.PAYLOAD_API_KEY) {
    return;
  }

  await deletePayloadProductsWorkflow(container).run({
    input: {
      product_ids: [data.id],
    },
  });
}

export const config: SubscriberConfig = {
  event: "product.deleted",
};
