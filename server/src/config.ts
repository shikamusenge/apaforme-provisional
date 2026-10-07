import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 4100),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  admin: {
    username: process.env.ADMIN_USERNAME || 'admin',
    password: process.env.ADMIN_PASSWORD || 'admin123',
    lang: (process.env.ADMIN_LANG || 'en') as 'ki' | 'en' | 'fr',
  },
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  socketSecret: process.env.SOCKET_SECRET || 'socket-secret',
  uploadsDir: process.cwd(),
  payment: {
    currency: process.env.PAYMENT_CURRENCY || 'RWF',
    /** Public base URL of the API — gateway callbacks are pointed here. */
    baseUrl: process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 4100}`,
    mtn: {
      subKey: process.env.MOMO_SUBSCRIPTION_KEY || '',
      apiKey: process.env.MOMO_API_KEY || '',
      targetEnv: process.env.MOMO_TARGET_ENV || 'sandbox',
      apiBase: process.env.MOMO_API_BASE || 'https://sandbox.momodeveloper.mtn.com',
      callbackUrl: process.env.MOMO_CALLBACK_URL || '',
    },
    airtel: {
      clientId: process.env.AIRTEL_CLIENT_ID || '',
      clientSecret: process.env.AIRTEL_CLIENT_SECRET || '',
      apiBase: process.env.AIRTEL_API_BASE || 'https://openapi.airtel.africa',
      callbackUrl: process.env.AIRTEL_CALLBACK_URL || '',
    },
  },
};