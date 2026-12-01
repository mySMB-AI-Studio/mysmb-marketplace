import type { ComputedFunction, PluginElementsModule } from './types.js';

const EVENTS_CHANNEL_NAME = 'Events & Webinars';

/**
 * Finds this community's events channel id for get_feed's `channelId` param
 * -- channel ids (and even slugs) differ per community. Most communities
 * name their events channel "Events & Webinars"; a community that doesn't
 * (seen live: one named it just "Events") still marks it with `type:
 * "event"`, used here as a fallback. A community with more than one
 * type:"event" channel (seen live: one also had a "[TEST] Marketplace
 * Events" channel) is handled by preferring the exact name match first.
 * Args: { channels: array of list_channels' channel objects }
 */
const channel_id_for_events: ComputedFunction = (args) => {
  const channels = Array.isArray(args.channels) ? (args.channels as Record<string, unknown>[]) : [];
  const byName = channels.find((c) => String(c.name ?? '') === EVENTS_CHANNEL_NAME);
  if (byName) return String(byName.id ?? '') || null;
  const byType = channels.find((c) => String(c.type ?? '') === 'event');
  return byType ? String(byType.id ?? '') || null : null;
};

const elements: PluginElementsModule = {
  slug: 'myconnect',
  functions: {
    channel_id_for_events,
  },
};

export default elements;
