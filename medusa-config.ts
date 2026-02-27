import { loadEnv, defineConfig } from "@medusajs/framework/utils";

loadEnv(process.env.NODE_ENV || "development", process.cwd());

const isDevelopment = process.env.NODE_ENV === "development"; // 

const databaseUrl = isDevelopment 
  ? (process.env.DATABASE_URL || "")
  : ( process.env.SUPABASE_URL || "");


const requiresSsl =
  databaseUrl.includes("sslmode=require") ||
  databaseUrl.includes("neon.tech") ||
  databaseUrl.includes("supabase.co");

const modules: any[] = [
  {
    resolve: "@medusajs/medusa/payment",
    options: {
      providers: [
        {
          resolve: "./src/modules/solidgate",
          id: "solidgate",
        },
      ],
    },
  },
];

if (process.env.PAYLOAD_API_KEY) {
  modules.push({
    resolve: "./src/modules/payload",
    options: {
      serverUrl: process.env.PAYLOAD_SERVER_URL || "http://localhost:8000",
      apiKey: process.env.PAYLOAD_API_KEY,
      userCollection: process.env.PAYLOAD_USER_COLLECTION || "users",
    },
  });
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: databaseUrl,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    },
    databaseDriverOptions: requiresSsl
      ? { ssl: { rejectUnauthorized: false } }
      : {},
  },
  modules: modules,  
  admin: {
    vite: (config) => {
      return {
        server: {
          ...config.server,
          host: "0.0.0.0",
          allowedHosts: ["localhost", ".localhost", "127.0.0.1"],
          hmr: {
            ...config.server?.hmr,
            port: 5173,
            clientPort: 5173,
          },
        },
      };
    },
  },
});