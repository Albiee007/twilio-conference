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

const intelligenceEnabled = process.env.INTELLIGENCE_ENABLED === 'true';
const existingServiceSid = process.env.INTELLIGENCE_SERVICE_SID || '';
const totalSteps = intelligenceEnabled ? 4 : 3;

async function setup() {
  console.log('\n  Twilio Conference — Setup\n');
  console.log(`  Base URL: ${baseUrl}`);
  console.log(`  Phone:    ${phoneNumber}`);
  console.log(`  Intelligence: ${intelligenceEnabled ? 'ENABLED' : 'DISABLED'}\n`);

  // 1. Create TwiML App
  console.log(`  [1/${totalSteps}] Creating TwiML App...`);
  const twimlApp = await client.applications.create({
    friendlyName: 'Conference Host App',
    voiceUrl: `${baseUrl}/voice/host`,
    voiceMethod: 'POST',
  });
  console.log(`         TwiML App SID: ${twimlApp.sid}`);

  // 2. Create API Key
  console.log(`  [2/${totalSteps}] Creating API Key...`);
  const apiKey = await client.newKeys.create({
    friendlyName: 'Conference Dashboard Key',
  });
  console.log(`         API Key SID:    ${apiKey.sid}`);
  console.log(`         API Secret:     ${apiKey.secret}`);

  // 3. Configure phone number webhook
  console.log(`  [3/${totalSteps}] Configuring phone number webhook...`);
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
  });
  console.log(`         Phone ${phoneNumber} → ${baseUrl}/voice/incoming`);

  // 4. Conversational Intelligence (conditional)
  let ciServiceSid = '';
  if (intelligenceEnabled) {
    console.log(`  [4/${totalSteps}] Setting up Conversational Intelligence...`);

    // Try to reuse existing service
    let ciService: any = null;

    if (existingServiceSid) {
      try {
        ciService = await client.intelligence.v2.services(existingServiceSid).fetch();
        console.log(`         Reusing existing service: ${ciService.sid}`);
      } catch {
        console.log(`         Existing SID ${existingServiceSid} not found, creating new...`);
      }
    }

    if (!ciService) {
      // Check if a service with our uniqueName already exists
      const existing = await client.intelligence.v2.services.list();
      ciService = existing.find((s: any) => s.uniqueName === 'conference-ci');

      if (ciService) {
        console.log(`         Found existing service "conference-ci": ${ciService.sid}`);
        // Update webhook URL in case BASE_URL changed
        await client.intelligence.v2.services(ciService.sid).update({
          webhookUrl: `${baseUrl}/webhooks/intelligence`,
          webhookHttpMethod: 'POST',
        });
        console.log(`         Updated webhook URL`);
      } else {
        ciService = await client.intelligence.v2.services.create({
          uniqueName: 'conference-ci',
          friendlyName: 'Conference Call Intelligence',
          autoTranscribe: false,
          webhookUrl: `${baseUrl}/webhooks/intelligence`,
          webhookHttpMethod: 'POST',
          languageCode: 'en-US',
        });
        console.log(`         Created new service: ${ciService.sid}`);
      }
    }

    ciServiceSid = ciService.sid;

    // Attach all prebuilt operators
    console.log('         Attaching prebuilt operators...');
    try {
      const operators = await client.intelligence.v2.prebuiltOperators.list();
      let attached = 0;
      for (const op of operators) {
        try {
          await (client.intelligence.v2 as any)
            .services(ciServiceSid)
            .operators(op.sid)
            .create();
          attached++;
          console.log(`           ✓ ${op.friendlyName || op.sid}`);
        } catch (err: any) {
          // Already attached or incompatible — skip
          if (err.code === 45601 || err.status === 409) {
            console.log(`           ~ ${op.friendlyName || op.sid} (already attached)`);
            attached++;
          } else {
            console.log(`           ✗ ${op.friendlyName || op.sid}: ${err.message}`);
          }
        }
      }
      console.log(`         ${attached}/${operators.length} operators attached`);
    } catch (err: any) {
      console.warn(`         WARNING: Could not list/attach operators: ${err.message}`);
      console.warn('         CI service created but operators may need manual setup.');
    }
  }

  // Print .env values
  console.log('\n  ──────────────────────────────────────────');
  console.log('  Update your .env with these values:\n');
  console.log(`  TWILIO_TWIML_APP_SID=${twimlApp.sid}`);
  console.log(`  TWILIO_API_KEY=${apiKey.sid}`);
  console.log(`  TWILIO_API_SECRET=${apiKey.secret}`);
  if (ciServiceSid) {
    console.log(`  INTELLIGENCE_SERVICE_SID=${ciServiceSid}`);
  }
  console.log('\n  ──────────────────────────────────────────\n');
  console.log('  Done! Restart your backend server to pick up the changes.\n');
}

setup().catch((err) => {
  console.error('\n  Setup failed:', err.message);
  process.exit(1);
});
