import {
	createWorkflow,
	transform,
	when,
	WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"
import {
	PayloadCollectionItem,
	PayloadUpsertData,
} from "../modules/payload/types"
import { updatePayloadItemsStep } from "./steps/update-payload-items"

type WorkflowInput = {
	product_ids: string[]
}

export const updatePayloadProductsWorkflow = createWorkflow(
	"update-payload-products",
	({ product_ids }: WorkflowInput) => {
		const { data: products } = useQueryGraphStep({
			entity: "product",
			fields: [
				"id",
				"title",
				"handle",
				"subtitle",
				"description",
				"created_at",
				"updated_at",
				"options.*",
				"variants.*",
				"variants.options.*",
				"thumbnail",
				"images.*",
				"payload_product.*",
			],
			filters: {
				id: product_ids,
			},
			options: {
				throwIfKeyNotFound: true,
			},
		})

		const updateData = transform(
			{
				products,
			},
			(data) => {
				const items: Array<PayloadUpsertData & { id: string }> = []

				data.products.forEach((product) => {
					const payloadProduct = (product as any)
						?.payload_product as PayloadCollectionItem
					if (!payloadProduct) {
						return
					}

					items.push({
						id: payloadProduct.id,
						medusa_id: product.id,
						createdAt: product.created_at as string,
						updatedAt: product.updated_at as string,
						title: product.title,
						handle: product.handle,
						subtitle: product.subtitle,
						description: product.description || "",
						options: product.options.map((option) => ({
							title: option.title,
							medusa_id: option.id,
						})),
						variants: product.variants.map((variant) => ({
							title: variant.title,
							medusa_id: variant.id,
							option_values: variant.options.map((option) => ({
								medusa_id: option.id,
								medusa_option_id: option.option?.id,
								value: option.value,
							})),
						})),
					})
				})

				return {
					collection: "products",
					items,
				}
			}
		)

		const result = when(
			{ updateData },
			(data) => data.updateData.items.length > 0
		).then(() => {
			return updatePayloadItemsStep(updateData)
		})

		const items = transform({ result }, (data) => data.result?.items || [])

		return new WorkflowResponse({
			items,
		})
	}
)
