export const channels = ['WEB', 'CHATBOT', 'SMS', 'IVRS', 'MOBILE', 'HELPLINE', 'INTEGRATED_PORTAL'];
// Replace adapters only after channel authentication, consent and delivery controls exist.
export function channelReceipt(channel) {
  if (!channels.includes(channel)) throw new Error('Unknown channel');
  return { channel, simulated: !['WEB', 'CHATBOT'].includes(channel), deliveredExternally: false, message: 'Saved locally. No external service was contacted.' };
}
