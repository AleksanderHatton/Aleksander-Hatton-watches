// These sold listings were withdrawn from the public catalogue on 23 December 2026.
// Keep the underlying stock, sale history and eBay links available to the dealer.
// IDs refer to individual listings. A new listing with the same reference is unaffected.
const withdrawn = new Set([
  '2db122a3-37e4-47a1-a2da-489f0d3dc694', // Breitling A13356
  '62e7e24c-000e-4cc9-842c-5c26e07b6ede', // Longines L5.655.4
  'fa2141e8-98af-4424-ae67-518c78e4f404', // Longines L5.656.4
  'be8eca85-d6ab-4bc7-9912-d74bf5805b9f', // Longines L3.741.4
  '6039aab2-ae13-43b4-a2a5-a33915707f1d', // TAG Heuer 962.213
  'cbd5885d-ff26-4d8d-b65d-f78cef3ef7a0', // TAG Heuer WAZ1110
  'f68d6fe4-6dd9-4d0d-9066-e59207df3c6f', // TAG Heuer CAH1110
  '0667e88e-6d60-42ff-bacd-1b40074756ff', // TAG Heuer CG1110-0
  '5ea8b61d-967e-49e0-8f96-5eb21165ee39', // Tissot T0354101103100
  '3f298217-07cd-4e14-ad4f-d03168a0c786', // Tissot T101917A
  'a4f1da88-e253-46ff-a66a-88d01fd40e49', // Tissot J376/476T
  'ab6c646a-24dd-4be5-89eb-6432e167f9e4', // Tissot J376/476
]);

// Apply before counts and pagination. An item returned to stock must still be visible.
export const publicStockFilter = `status.neq.Sold,id.not.in.(${[...withdrawn].join(',')})`;

// Condition pages and access requests normally have no need to load a watch first.
export async function isWithdrawnSale(db: any, id: string) {
  if (!withdrawn.has(id.toLowerCase())) return false;
  const { data, error } = await db.from('watches').select('status').eq('id', id).maybeSingle();
  if (error) throw error;
  return !data || data.status === 'Sold';
}
