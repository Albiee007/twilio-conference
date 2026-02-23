/**
 * One-time setup script to configure Twilio resources:
 *  1. Creates a TwiML App (Voice URL → /voice/host for browser-based host)
 *  2. Configures your phone number's incoming call webhook → /voice/incoming
 *  3. Creates an API Key + Secret (for Twilio Client JS SDK)
 *
 * Usage:
 *   npx ts-node src/setup.ts
 *
 * Prerequisites in .env:
 *   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, BASE_URL
 */

import dotenv from 'dotenv';
import twilio from 'twilio';

dotenv.config();

const accountSid = process.env.TWILIO_ACCOUNT_SID!;
const authToken = process.env.TWILIO_AUTH_TOKEN!;
const phoneNumber = process.env.TWILIO_PHONE_NUMBER!;
const baseUrl = process.env.BASE_URL!;

if (!accountSid || !authToken || !phoneNumber || !baseUrl) {
  console.error('\n  Missing required .env values. Make sure these are set:');
  console.error('    TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, BASE_URL\n');
  process.exit(1);
}

const client = twilio(accountSid, authToken);

async function setup() {
  console.log('\n  Twilio Conference — Setup\n');
  console.log(`  Base URL: ${baseUrl}`);
  console.log(`  Phone:    ${phoneNumber}\n`);

  // 1. Create TwiML App
  console.log('  [1/3] Creating TwiML App...');
  const twimlApp = await client.applications.create({
    friendlyName: 'Conference Host App',
    voiceUrl: `${baseUrl}/voice/host`,
    voiceMethod: 'POST',
  });
  console.log(`         TwiML App SID: ${twimlApp.sid}`);

  // 2. Create API Key
  console.log('  [2/3] Creating API Key...');
  const apiKey = await client.newKeys.create({
    friendlyName: 'Conference Dashboard Key',
  });
  console.log(`         API Key SID:    ${apiKey.sid}`);
  console.log(`         API Secret:     ${apiKey.secret}`);

  // 3. Configure phone number webhook
  console.log('  [3/3] Configuring phone number webhook...');
  const incomingNumbers = await client.incomingPhoneNumbers.list({
    phoneNumber: phoneNumber,
  });

  if (incomingNumbers.length === 0) {
    console.error(`\n  ERROR: Phone number ${phoneNumber} not found in your account.\n`);
    process.exit(1);
  }

  await client.incomingPhoneNumbers(incomingNumbers[0].sid).update({
    voiceUrl: `${baseUrl}/voice/incoming`,
    voiceMethod: 'POST',
    statusCallback: `${baseUrl}/webhooks/conference`,
    statusCallbackMethod: 'POST',
  });
  console.log(`         Phone ${phoneNumber} → ${baseUrl}/voice/incoming`);

  // Print .env values
  console.log('\n  ──────────────────────────────────────────');
  console.log('  Update your .env with these values:\n');
  console.log(`  TWILIO_TWIML_APP_SID=${twimlApp.sid}`);
  console.log(`  TWILIO_API_KEY=${apiKey.sid}`);
  console.log(`  TWILIO_API_SECRET=${apiKey.secret}`);
  console.log('\n  ──────────────────────────────────────────\n');
  console.log('  Done! Restart your backend server to pick up the changes.\n');
}

setup().catch((err) => {
  console.error('\n  Setup failed:', err.message);
  process.exit(1);
});
