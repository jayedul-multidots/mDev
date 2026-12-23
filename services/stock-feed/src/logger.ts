/**
 * Structured logger: one JSON object per line, info and debug on stdout, warn
 * and error on stderr, as `docker compose logs` shows them.
 *
 * Never pass secrets (tokens, API keys, URLs that carry them) in a context.
 */

export const LOG_LEVELS = [ 'debug', 'info', 'warn', 'error' ] as const;

export type LogLevel = ( typeof LOG_LEVELS )[ number ];

export type LogContext = Record< string, unknown >;

export interface Logger {
	debug: ( message: string, context?: LogContext ) => void;
	info: ( message: string, context?: LogContext ) => void;
	warn: ( message: string, context?: LogContext ) => void;
	error: ( message: string, context?: LogContext ) => void;
}

export interface LoggerOptions {
	/** Lowest level written. */
	level?: LogLevel;
	/** Receives each serialized entry; defaults to stdout/stderr. */
	write?: ( level: LogLevel, line: string ) => void;
	/** Returns the current time. */
	now?: () => Date;
}

const SEVERITY: Readonly< Record< LogLevel, number > > = {
	debug: 10,
	info: 20,
	warn: 30,
	error: 40,
};

/**
 * Whether a string is a log level.
 *
 * @param value Candidate.
 * @return True for debug, info, warn and error.
 */
export function isLogLevel( value: string ): value is LogLevel {
	return ( LOG_LEVELS as readonly string[] ).includes( value );
}

/**
 * Write one line to stdout or stderr, by level.
 *
 * @param level Log level.
 * @param line  Serialized entry.
 */
function writeToConsole( level: LogLevel, line: string ): void {
	const stream =
		level === 'warn' || level === 'error' ? process.stderr : process.stdout;
	stream.write( `${ line }\n` );
}

/**
 * Create a logger.
 *
 * @param options       Options.
 * @param options.level
 * @param options.write
 * @param options.now
 * @return Logger.
 */
export function createLogger( {
	level = 'info',
	write = writeToConsole,
	now = () => new Date(),
}: LoggerOptions = {} ): Logger {
	const threshold = SEVERITY[ level ];

	const log = (
		entryLevel: LogLevel,
		message: string,
		context: LogContext = {}
	): void => {
		if ( SEVERITY[ entryLevel ] < threshold ) {
			return;
		}
		write(
			entryLevel,
			JSON.stringify( {
				time: now().toISOString(),
				level: entryLevel,
				message,
				...context,
			} )
		);
	};

	return {
		debug: ( message, context ) => log( 'debug', message, context ),
		info: ( message, context ) => log( 'info', message, context ),
		warn: ( message, context ) => log( 'warn', message, context ),
		error: ( message, context ) => log( 'error', message, context ),
	};
}

/** Logger that discards everything (tests). */
export const silentLogger: Logger = Object.freeze( {
	debug: () => {},
	info: () => {},
	warn: () => {},
	error: () => {},
} );

/**
 * Message of one error. An AggregateError (thrown by a connection attempt
 * that tried several addresses) usually has an empty message, so its inner
 * errors' messages are used instead.
 *
 * @param error Error or thrown value.
 * @return Message, possibly "".
 */
function ownMessage( error: unknown ): string {
	if ( ! ( error instanceof Error ) ) {
		return String( error );
	}
	if ( error.message === '' && error instanceof AggregateError ) {
		return error.errors
			.map( ( inner: unknown ) =>
				inner instanceof Error ? inner.message : String( inner )
			)
			.filter( ( message ) => message !== '' )
			.join( '; ' );
	}
	return error.message;
}

/**
 * An error's message followed by its causes, e.g. "fetch failed (connect
 * ECONNREFUSED 10.0.0.5:80)": fetch() puts the useful part in `cause`.
 *
 * @param error Thrown value.
 * @return Message.
 */
export function errorMessage( error: unknown ): string {
	const parts: string[] = [];
	let current: unknown = error;
	for ( let depth = 0; current && depth < 3; depth++ ) {
		const message = ownMessage( current );
		if ( message !== '' && ! parts.includes( message ) ) {
			parts.push( message );
		}
		current = current instanceof Error ? current.cause : undefined;
	}

	const [ first = 'Unknown error', ...causes ] = parts;
	return causes.length > 0 ? `${ first } (${ causes.join( ': ' ) })` : first;
}
