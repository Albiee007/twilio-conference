import dotenv from 'dotenv';
import twilio from 'twilio';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3001', 10),
  baseUrl: process.env.BASE_URL || 'http://localhost:3001', // ngrok URL in dev

  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    phoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
    apiKey: process.env.TWILIO_API_KEY || '',
    apiSecret: process.env.TWILIO_API_SECRET || '',
    twimlAppSid: process.env.TWILIO_TWIML_APP_SID || '',
  },

  // 'twilio' | 'deepgram' | 'none'
  transcriptionProvider: (process.env.TRANSCRIPTION_PROVIDER || 'none') as 'twilio' | 'deepgram' | 'none',
  deepgramApiKey: process.env.DEEPGRAM_API_KEY || '',

  // Conversational Intelligence
  intelligenceEnabled: process.env.INTELLIGENCE_ENABLED === 'true',
  intelligenceServiceSid: process.env.INTELLIGENCE_SERVICE_SID || '',

  conferenceName: 'MainRoom',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};

export const twilioClient = twilio(config.twilio.accountSid, config.twilio.authToken);
