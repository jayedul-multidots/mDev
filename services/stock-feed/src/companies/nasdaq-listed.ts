/**
 * Nasdaq's symbol directory: every Nasdaq-listed security, published free by
 * Nasdaq and refreshed during the trading day.
 *
 * Pipe-delimited text: a header row, one row per security, and a trailer row
 * "File Creation Time: MMDDYYYYHH:MM" that marks a complete download.
 *
 * @see https://www.nasdaqtrader.com/Trader.aspx?id=symboldirdefs
 */

/** One row of the directory. */
export interface Security {
	symbol: string;
	securityName: string;
	/** Q (Global Select), G (Global Market) or S (Capital Market). */
	marketCategory: string;
	testIssue: boolean;
	/** N (normal), D (deficient), E (delinquent), ... */
	financialStatus: string;
	roundLotSize: number;
	etf: boolean;
}

/** A parsed directory file. */
export interface SymbolDirectory {
	securities: Security[];
	/** Trailer timestamp, MMDDYYYYHH:MM in US Eastern time. */
	fileCreationTime: string;
}

/**
 * A company as WordPress's sync route takes it (snake_case keys, as in the
 * route's JSON schema).
 */
export interface CompanyRecord {
	symbol: string;
	name: string;
	security_name: string;
	exchange: string;
	market_category: string;
	financial_status: string;
	round_lot_size: number;
}

export interface FetchNasdaqListedOptions {
	url: string;
	timeoutMs: number;
	fetch?: typeof fetch;
}

const REQUIRED_COLUMNS = [
	'Symbol',
	'Security Name',
	'Market Category',
	'Test Issue',
	'Financial Status',
	'Round Lot Size',
	'ETF',
] as const;

type Column = ( typeof REQUIRED_COLUMNS )[ number ];

const TRAILER_PREFIX = 'File Creation Time:';

/** Instruments that are not a share in a company (when not common/ordinary). */
const NON_SHARE_DESCRIPTOR =
	/\b(?:warrants?|units?|rights?|notes?|debentures?|preferred|subordinated)\b/i;

/** Descriptors that always denote company shares, e.g. MLP "Common Units". */
const SHARE_DESCRIPTOR = /\b(?:common|ordinary)\b/i;

/**
 * The downloaded file is not in the expected format (or was cut short).
 */
export class SourceFormatError extends Error {
	/**
	 * @param message What is wrong.
	 */
	constructor( message: string ) {
		super( message );
		this.name = 'SourceFormatError';
	}
}

/**
 * Parse nasdaqlisted.txt.
 *
 * @param  text File contents.
 * @return Parsed rows and the trailer's timestamp.
 * @throws {SourceFormatError} On a missing column or trailer.
 */
export function parseNasdaqListed( text: string ): SymbolDirectory {
	const [ headerLine, ...rows ] = text
		.split( /\r?\n/ )
		.filter( ( line ) => line.trim() !== '' );
	if ( headerLine === undefined ) {
		throw new SourceFormatError( 'The symbol directory is empty.' );
	}

	const header = headerLine.split( '|' ).map( ( column ) => column.trim() );
	const missing = REQUIRED_COLUMNS.filter(
		( column ) => ! header.includes( column )
	);
	if ( missing.length > 0 ) {
		throw new SourceFormatError(
			`The symbol directory lacks the columns: ${ missing.join( ', ' ) }.`
		);
	}
	const position = new Map(
		header.map( ( name, index ) => [ name, index ] as const )
	);

	let fileCreationTime = '';
	const securities: Security[] = [];

	for ( const row of rows ) {
		if ( row.startsWith( TRAILER_PREFIX ) ) {
			fileCreationTime = (
				row.slice( TRAILER_PREFIX.length ).split( '|' )[ 0 ] ?? ''
			).trim();
			continue;
		}

		const cells = row.split( '|' ).map( ( cell ) => cell.trim() );
		if ( cells.length < header.length ) {
			continue;
		}
		const cell = ( column: Column ): string =>
			cells[ position.get( column ) ?? -1 ] ?? '';

		securities.push( {
			symbol: cell( 'Symbol' ),
			securityName: cell( 'Security Name' ),
			marketCategory: cell( 'Market Category' ),
			testIssue: cell( 'Test Issue' ) === 'Y',
			financialStatus: cell( 'Financial Status' ),
			roundLotSize: Number.parseInt( cell( 'Round Lot Size' ), 10 ) || 0,
			etf: cell( 'ETF' ) === 'Y',
		} );
	}

	if ( fileCreationTime === '' ) {
		throw new SourceFormatError(
			'The symbol directory has no "File Creation Time" trailer; the download is incomplete.'
		);
	}

	return { securities, fileCreationTime };
}

/**
 * Split "Apple Inc. - Common Stock" into the issuer and the instrument.
 *
 * @param securityName Security Name column.
 * @return Parts; descriptor is "" when the name has no " - " separator.
 */
export function splitSecurityName( securityName: string ): {
	issuer: string;
	descriptor: string;
} {
	const separator = securityName.indexOf( ' - ' );
	if ( separator <= 0 ) {
		return { issuer: securityName.trim(), descriptor: '' };
	}
	return {
		issuer: securityName.slice( 0, separator ).trim(),
		descriptor: securityName.slice( separator + 3 ).trim(),
	};
}

/**
 * Whether a security is a share in a company (common or ordinary stock, ADS,
 * partnership units), rather than a warrant, right, unit, note or preferred.
 *
 * @param securityName Security Name column.
 * @return True for company shares.
 */
export function isCompanyShare( securityName: string ): boolean {
	const { descriptor } = splitSecurityName( securityName );
	const instrument = descriptor === '' ? securityName : descriptor;

	return (
		SHARE_DESCRIPTOR.test( instrument ) ||
		! NON_SHARE_DESCRIPTOR.test( instrument )
	);
}

/**
 * Turn directory rows into company records: live issues only, no ETFs unless
 * asked, and company shares only.
 *
 * @param securities          Rows from parseNasdaqListed().
 * @param options             Options.
 * @param options.includeEtfs Keep ETFs.
 * @return Company records, in source order.
 */
export function toCompanies(
	securities: readonly Security[],
	{ includeEtfs = false }: { includeEtfs?: boolean } = {}
): CompanyRecord[] {
	return securities
		.filter(
			( security ) =>
				! security.testIssue &&
				( includeEtfs || ! security.etf ) &&
				security.symbol !== '' &&
				isCompanyShare( security.securityName )
		)
		.map( ( security ) => ( {
			symbol: security.symbol,
			name: splitSecurityName( security.securityName ).issuer,
			security_name: security.securityName,
			exchange: 'NASDAQ',
			market_category: security.marketCategory,
			financial_status: security.financialStatus,
			round_lot_size: security.roundLotSize,
		} ) );
}

/**
 * Download and parse the directory.
 *
 * @param options           Options.
 * @param options.url
 * @param options.timeoutMs
 * @param options.fetch
 * @return Parsed file.
 */
export async function fetchNasdaqListed( {
	url,
	timeoutMs,
	fetch: fetchImpl = globalThis.fetch,
}: FetchNasdaqListedOptions ): Promise< SymbolDirectory > {
	const response = await fetchImpl( url, {
		headers: { Accept: 'text/plain' },
		signal: AbortSignal.timeout( timeoutMs ),
	} );
	if ( ! response.ok ) {
		throw new Error(
			`The symbol directory returned HTTP ${ response.status }.`
		);
	}

	return parseNasdaqListed( await response.text() );
}
