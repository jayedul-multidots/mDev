/**
 * Finnhub trade stream adapter for the price stream.
 *
 * One WebSocket per API key; the client sends one subscribe message per
 * symbol, and Finnhub pushes trades in batches plus periodic pings:
 *
 *   {"type":"trade","data":[{"s":"AAPL","p":187.2,"t":1700000000000,"v":100}]}
 *   {"type":"ping"}
 *   {"type":"error","msg":"..."}
 *
 * @see https://finnhub.io/docs/api/websocket-trades
 */

import { isRecord } from '../guards.ts';
import type { ParsedMessage, PriceProvider, Tick } from './types.ts';

const STREAM_URL = 'wss://ws.finnhub.io';

/**
 * Normalize one Finnhub trade ({s, p, t, v}).
 *
 * @param trade Raw trade.
 * @return Tick, or null when the trade is unusable.
 */
function toTick( trade: unknown ): Tick | null {
	if ( ! isRecord( trade ) ) {
		return null;
	}
	const symbol = typeof trade.s === 'string' ? trade.s.trim() : '';
	const price = Number( trade.p );
	const timestamp = Number( trade.t );

	if (
		symbol === '' ||
		! Number.isFinite( price ) ||
		price <= 0 ||
		! Number.isInteger( timestamp ) ||
		timestamp <= 0
	) {
		return null;
	}

	const size = Number( trade.v );
	return {
		symbol,
		price,
		size: Number.isFinite( size ) && size >= 0 ? size : 0,
		timestamp,
	};
}

/**
 * Create the adapter.
 *
 * @param apiKey Finnhub API key (FINNHUB_API_KEY). It travels in the
 *               connection URL, so never log url().
 * @return Provider adapter.
 */
export function createFinnhubProvider( apiKey: string ): PriceProvider {
	return Object.freeze( {
		name: 'finnhub',

		url(): string {
			const url = new URL( STREAM_URL );
			url.searchParams.set( 'token', apiKey );
			return url.href;
		},

		subscribeMessages( symbols: readonly string[] ): string[] {
			return symbols.map( ( symbol ) =>
				JSON.stringify( { type: 'subscribe', symbol } )
			);
		},

		parse( text: string ): ParsedMessage {
			let message: unknown;
			try {
				message = JSON.parse( text );
			} catch {
				return { ticks: [], error: 'Message is not JSON.' };
			}
			if ( ! isRecord( message ) ) {
				return { ticks: [] };
			}

			if ( message.type === 'trade' && Array.isArray( message.data ) ) {
				return {
					ticks: message.data
						.map( toTick )
						.filter( ( tick ): tick is Tick => tick !== null ),
				};
			}
			if ( message.type === 'error' ) {
				return {
					ticks: [],
					error: String( message.msg ?? 'Unknown provider error.' ),
				};
			}

			return { ticks: [] };
		},
	} );
}
