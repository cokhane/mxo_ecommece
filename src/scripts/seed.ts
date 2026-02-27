import { CreateInventoryLevelInput, ExecArgs } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createInventoryLevelsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresStep,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows";
import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";

const updateStoreCurrencies = createWorkflow(
  "update-store-currencies",
  (input: {
    supported_currencies: { currency_code: string; is_default?: boolean }[];
    store_id: string;
  }) => {
    const normalizedInput = transform({ input }, (data) => {
      return {
        selector: { id: data.input.store_id },
        update: {
          supported_currencies: data.input.supported_currencies.map(
            (currency) => {
              return {
                currency_code: currency.currency_code,
                is_default: currency.is_default ?? false,
              };
            }
          ),
        },
      };
    });

    const stores = updateStoresStep(normalizedInput);

    return new WorkflowResponse(stores);
  }
);

export default async function seedDemoData({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);

  // Check if already seeded
  const salesChannelModuleService = container.resolve(Modules.SALES_CHANNEL);
  const existingChannels = await salesChannelModuleService.listSalesChannels({
    name: "&you",
  });

  if (existingChannels.length > 0) {
    logger.info("Database already seeded. Skipping seed script.");
    return;
  }

  logger.info("Starting seed...");

  const link = container.resolve(ContainerRegistrationKeys.LINK);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const fulfillmentModuleService = container.resolve(Modules.FULFILLMENT);
  const storeModuleService = container.resolve(Modules.STORE);

  const countries = ["ph"];

  logger.info("Seeding store data...");
  const [store] = await storeModuleService.listStores();
  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        supported_locales: [{ locale_code: "en-PH" }],
      },
    },
  });

  const { result: salesChannelResult } = await createSalesChannelsWorkflow(
    container
  ).run({
    input: {
      salesChannelsData: [
        {
          name: "&you",
        },
      ],
    },
  });
  const defaultSalesChannel = salesChannelResult;

  await updateStoreCurrencies(container).run({
    input: {
      store_id: store.id,
      supported_currencies: [
        {
          currency_code: "php",
          is_default: true,
        },
      ],
    },
  });

  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        default_sales_channel_id: defaultSalesChannel[0].id,
      },
    },
  });

  logger.info("Seeding region data...");
  const { result: regionResult } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: "Philippines",
          currency_code: "php",
          countries: ["ph"],
          payment_providers: ["pp_solidgate_solidgate"],
        },
      ],
    },
  });
  const philippinesRegion = regionResult[0];
  logger.info("Finished seeding regions.");

  logger.info("Seeding tax regions...");
  await createTaxRegionsWorkflow(container).run({
    input: countries.map((country_code) => ({
      country_code,
      provider_id: "tp_system",
    })),
  });
  logger.info("Finished seeding tax regions.");

  logger.info("Seeding stock location data...");
  const { result: stockLocationResult } = await createStockLocationsWorkflow(
    container
  ).run({
    input: {
      locations: [
        {
          name: "Fort Legend Tower",
          address: {
            address_1: "Fort Legend Tower",
            address_2: "1634",
            city: "Taguig",
            province: "Metro Manila",
            country_code: "PH",
          },
        },
      ],
    },
  });
  const stockLocation = stockLocationResult[0];

  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        default_location_id: stockLocation.id,
      },
    },
  });

  await link.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_provider_id: "manual_manual",
    },
  });

  logger.info("Seeding fulfillment data...");
  const shippingProfiles = await fulfillmentModuleService.listShippingProfiles({
    type: "default",
  });
  let shippingProfile = shippingProfiles.length ? shippingProfiles[0] : null;

  if (!shippingProfile) {
    const { result: shippingProfileResult } =
      await createShippingProfilesWorkflow(container).run({
        input: {
          data: [
            {
              name: "General shipping rates",
              type: "default",
            },
          ],
        },
      });
    shippingProfile = shippingProfileResult[0];
  }

  const fulfillmentSet = await fulfillmentModuleService.createFulfillmentSets({
    name: "Fort Legend Tower",
    type: "shipping",
    service_zones: [
      {
        name: "Philippines",
        geo_zones: [
          {
            country_code: "ph",
            type: "country",
          },
        ],
      },
    ],
  });

  await link.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_set_id: fulfillmentSet.id,
    },
  });

  await createShippingOptionsWorkflow(container).run({
    input: [
      {
        name: "Free nationwide shipping",
        price_type: "flat",
        provider_id: "manual_manual",
        service_zone_id: fulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: "Standard",
          description: "Ship in 2-3 days.",
          code: "standard",
        },
        prices: [
          {
            currency_code: "php",
            amount: 0,
          },
          {
            region_id: philippinesRegion.id,
            amount: 0,
          },
        ],
        rules: [
          {
            attribute: "enabled_in_store",
            value: "true",
            operator: "eq",
          },
          {
            attribute: "is_return",
            value: "false",
            operator: "eq",
          },
        ],
      },
    ],
  });
  logger.info("Finished seeding fulfillment data.");

  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: {
      id: stockLocation.id,
      add: [defaultSalesChannel[0].id],
    },
  });
  logger.info("Finished seeding stock location data.");

  logger.info("Creating admin user...");
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  let adminUserId = adminEmail || "system"; 

  if (adminEmail && adminPassword) {
    try {
      const authModuleService = container.resolve(Modules.AUTH);
      const userModuleService = container.resolve(Modules.USER);

      const { success, authIdentity, error } = await authModuleService.register(
        "emailpass",
        {
          body: {
            email: adminEmail,
            password: adminPassword,
          },
        }
      );

      if (!success || error) {
        throw new Error(error || "Failed to register auth identity");
      }

      const user = await userModuleService.createUsers({
        email: adminEmail,
      });

      await authModuleService.updateAuthIdentities({
        id: authIdentity!.id,
        app_metadata: {
          user_id: user.id,
        },
      });

      adminUserId = user.id;
      logger.info(`Admin user created: ${adminEmail}`);
    } catch (error: any) {
      if (
        error.message?.includes("already exists") ||
        error.message?.includes("Identity")
      ) {
        logger.info(`Admin user already exists: ${adminEmail}`);
      } else {
        logger.warn(`Failed to create admin user: ${error.message}`);
      }
    }
  } else {
    logger.warn(
      "ADMIN_EMAIL or ADMIN_PASSWORD not set, skipping admin user creation"
    );
  }

  logger.info("Seeding publishable API key data...");
  const { result: publishableApiKeyResult } = await createApiKeysWorkflow(
    container
  ).run({
    input: {
      api_keys: [
        {
          title: "&you",
          type: "publishable",
          created_by: adminUserId,
        },
      ],
    },
  });
  const publishableApiKey = publishableApiKeyResult[0];

  await linkSalesChannelsToApiKeyWorkflow(container).run({
    input: {
      id: publishableApiKey.id,
      add: [defaultSalesChannel[0].id],
    },
  });
  logger.info("Finished seeding publishable API key data.");

  logger.info("Seeding product data...");

  const { result: categoryResult } = await createProductCategoriesWorkflow(
    container
  ).run({
    input: {
      product_categories: [
        {
          name: "Weight-loss",
          is_active: true,
        },
        {
          name: "Hair Growth",
          is_active: true,
        },
        {
          name: "Sexual-health",
          is_active: true,
        },
      ],
    },
  });

  // await createProductsWorkflow(container).run({
  //   input: {
  //     products: [
  //       {
  //         title: "Compounded Tirzepatide",
  //         category_ids: [
  //           categoryResult.find((cat) => cat.name === "Weight-loss")!.id,
  //         ],
  //         description: "Weight-loss treatment",
  //         handle: "compounded-tirzepatide",
  //         weight: 100,
  //         status: ProductStatus.PUBLISHED,
  //         shipping_profile_id: shippingProfile.id,
  //         images: [],
  //         options: [
  //           {
  //             title: "Select a treatment",
  //             values: [
  //               "4 x pre-filled 2.5 mg syringes (10 mg)",
  //               "1 vial of 50 mg tirzepatide",
  //               "1 vial of 75 mg tirzepatide",
  //             ],
  //           },
  //         ],
  //         variants: [
  //           {
  //             title: "4 x pre-filled 2.5 mg syringes (10 mg)",
  //             sku: "1016-1",
  //             options: {
  //               "Select a treatment": "4 x pre-filled 2.5 mg syringes (10 mg)",
  //             },
  //             prices: [
  //               {
  //                 amount: 9990,
  //                 currency_code: "php",
  //               },
  //             ],
  //           },
  //           {
  //             title: "1 vial of 50 mg tirzepatide",
  //             sku: "1016-2",
  //             options: {
  //               "Select a treatment": "1 vial of 50 mg tirzepatide",
  //             },
  //             prices: [
  //               {
  //                 amount: 17990,
  //                 currency_code: "php",
  //               },
  //             ],
  //           },
  //           {
  //             title: "1 vial of 75 mg tirzepatide",
  //             sku: "1016-3",
  //             options: {
  //               "Select a treatment": "1 vial of 75 mg tirzepatide",
  //             },
  //             prices: [
  //               {
  //                 amount: 19990,
  //                 currency_code: "php",
  //               },
  //             ],
  //           },
  //         ],
  //         sales_channels: [
  //           {
  //             id: defaultSalesChannel[0].id,
  //           },
  //         ],
  //       },
  //     ],
  //   },
  // });
  // logger.info("Finished seeding product data.");

  logger.info("Seeding inventory levels.");

  const { data: inventoryItems } = await query.graph({
    entity: "inventory_item",
    fields: ["id"],
  });

  const inventoryLevels: CreateInventoryLevelInput[] = [];
  for (const inventoryItem of inventoryItems) {
    const inventoryLevel = {
      location_id: stockLocation.id,
      stocked_quantity: 10000,
      inventory_item_id: inventoryItem.id,
    };
    inventoryLevels.push(inventoryLevel);
  }

  await createInventoryLevelsWorkflow(container).run({
    input: {
      inventory_levels: inventoryLevels,
    },
  });

  logger.info("Finished seeding inventory levels data.");
  logger.info("Seed completed successfully!");
}