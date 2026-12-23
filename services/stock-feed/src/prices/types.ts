/**
 * Types shared by the price provider adapters, the stream and the store.
 */

/** One trade. */
export interface Tick {
	symbol: string;
	price: number;
	/** Shares traded (0 when the provider does not say). */
	size: number;
	/** Trade time, ms since the epoch. */
	timestamp: number;
}

/** What a provider made of one WebSocket message. */
export interface ParsedMessage {
	ticks: Tick[];
	/** The provider's error message, if it sent one. */
	error?: string;
}

/**
 * A price provider's WebSocket protocol. Adding a provider means
 * implementing these four members (see finnhub.ts).
 */
export interface PriceProvider {
	readonly name: string;
	/** WebSocket URL. It may carry the API key: never log it. */
	url: () => string;
	/** Messages to send once connected. */
	subscribeMessages: ( symbols: readonly string[] ) => string[];
	/** Interpret one text message. */
	parse: ( text: string ) => ParsedMessage;
}
