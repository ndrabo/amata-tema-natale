<?php
namespace Amata\TemaNatale;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The couple calculator's newsletter box -> Brevo double opt-in.
 *
 * 0.8.0: first build. 0.8.1: security review's first review (Origin + JSON only, one mail per address a day, strict
 * constants, rig-only Brevo address, 5 s timeout, no PHP warning on a junk honeypot).
 * 0.8.2: security review's re-check (docs/security/amata-compat-tool-0.8.1-recheck-2026-12-04.md) and the owner's decision 46:
 *   NEW-1  the per-address limit uses a NORMALISED address (lower case, no "+tag", Gmail dots ignored and
 *          googlemail.com = gmail.com), IPv6 is counted per /64, and a HARD daily ceiling (300 accepted sign-ups)
 *          refuses until midnight (site time) and raises the wp-admin notice, once a day, at or above the ceiling;
 *   NEW-2  the per-IP limit is checked and charged BEFORE the per-address check, so no answer tells whether an
 *          address was used today;
 *   NEW-4  the key pattern is anchored with \A … \z (a trailing line break no longer passes);
 *   NEW-5  an address is charged only after Brevo accepted the request, so a failed send never blocks a retry.
 *
 * OFF BY DEFAULT, TWICE: the route exists only when the three constants below are defined in wp-config.php and
 * valid; the box is printed only when the widget's switch is also on.
 *
 * What leaves the site, only after the visitor ticks the sign-up box: the email and the two Sun-sign NAMES (one of
 * twelve fixed words each). The key is never printed, logged or returned.
 *
 *   define( 'AMATA_TN_BREVO_KEY', '...' );           // Amata's Brevo API key (v3)
 *   define( 'AMATA_TN_BREVO_LIST_ID', 12 );          // the list the contact joins (a whole number)
 *   define( 'AMATA_TN_BREVO_DOI_TEMPLATE', 34 );     // the double opt-in template id (a whole number)
 */
final class Newsletter {

	public const NS           = 'amata-tn/v1';
	public const ROUTE        = '/compat-newsletter';
	public const ALARM_OPTION = 'amata_tn_nl_alarm';

	private const SIGNS = [
		'Ariete', 'Toro', 'Gemelli', 'Cancro', 'Leone', 'Vergine',
		'Bilancia', 'Scorpione', 'Sagittario', 'Capricorno', 'Acquario', 'Pesci',
	];

	private const PER_IP_PER_HOUR = 5;
	private const DAILY_CEILING   = 300; // owner, decision 46: a hard ceiling; reaching it refuses until midnight
	private const MAX_BODY_BYTES  = 1024;
	private const BREVO_TIMEOUT_S = 5;

	public static function init(): void {
		if ( self::configured() ) {
			add_action( 'rest_api_init', [ self::class, 'register_route' ] );
			if ( is_admin() ) {
				add_action( 'admin_notices', [ self::class, 'alarm_notice' ] );
			}
		}
	}

	/** A positive whole number written as an int or as digits only (no sign, no leading zero, no spaces). */
	private static function positive_id( $v ): int {
		if ( is_int( $v ) ) {
			return $v > 0 ? $v : 0;
		}
		if ( is_string( $v ) && preg_match( '/\A[1-9][0-9]{0,9}\z/', $v ) ) {
			return (int) $v;
		}
		return 0;
	}

	private static function key(): string {
		if ( ! defined( 'AMATA_TN_BREVO_KEY' ) || ! is_string( AMATA_TN_BREVO_KEY ) ) {
			return '';
		}
		$k = AMATA_TN_BREVO_KEY;
		// printable ASCII, no spaces, a plausible length; \A…\z so a pasted trailing line break also fails (NEW-4)
		return preg_match( '/\A[\x21-\x7E]{20,200}\z/', $k ) ? $k : '';
	}

	public static function configured(): bool {
		return '' !== self::key()
			&& defined( 'AMATA_TN_BREVO_LIST_ID' ) && self::positive_id( AMATA_TN_BREVO_LIST_ID ) > 0
			&& defined( 'AMATA_TN_BREVO_DOI_TEMPLATE' ) && self::positive_id( AMATA_TN_BREVO_DOI_TEMPLATE ) > 0;
	}

	public static function register_route(): void {
		register_rest_route(
			self::NS,
			self::ROUTE,
			[
				'methods'             => 'POST',
				'callback'            => [ self::class, 'handle' ],
				// Public on purpose: anonymous visitors subscribe. Only the site's own pages may call it (Origin check),
				// abuse is bounded per IP, per normalised address, by a hard daily ceiling and by Brevo's double opt-in.
				'permission_callback' => '__return_true',
			]
		);
	}

	private static function fail( int $status, string $code ): \WP_REST_Response {
		return new \WP_REST_Response( [ 'ok' => false, 'code' => $code ], $status );
	}

	private static function ok(): \WP_REST_Response {
		return new \WP_REST_Response( [ 'ok' => true ], 200 );
	}

	/** scheme://host[:port] of the site, lower-case. */
	private static function site_origin(): string {
		$p = wp_parse_url( home_url() );
		if ( ! is_array( $p ) || empty( $p['scheme'] ) || empty( $p['host'] ) ) {
			return '';
		}
		return strtolower( $p['scheme'] . '://' . $p['host'] . ( isset( $p['port'] ) ? ':' . $p['port'] : '' ) );
	}

	/**
	 * NEW-1: the address as a MAILBOX, for the limit key only (the mail still goes to what the visitor typed):
	 * lower case; "+tag" dropped for every domain; for gmail.com / googlemail.com the dots are dropped and both
	 * domains count as gmail.com. victim+1@gmail.com, v.ictim@gmail.com and victim@googlemail.com are one key.
	 */
	public static function mailbox_key( string $email ): string {
		$email = strtolower( trim( $email ) );
		$at    = strrpos( $email, '@' );
		if ( false === $at ) {
			return $email;
		}
		$local  = substr( $email, 0, $at );
		$domain = substr( $email, $at + 1 );
		$plus   = strpos( $local, '+' );
		if ( false !== $plus ) {
			$local = substr( $local, 0, $plus );
		}
		if ( 'gmail.com' === $domain || 'googlemail.com' === $domain ) {
			$local  = str_replace( '.', '', $local );
			$domain = 'gmail.com';
		}
		return $local . '@' . $domain;
	}

	/** NEW-1: the client for the per-IP limit: an IPv4 address, or the /64 network of an IPv6 address. */
	public static function client_key( string $ip ): string {
		if ( filter_var( $ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 ) ) {
			$bin = inet_pton( $ip );
			if ( false !== $bin && 16 === strlen( $bin ) ) {
				return 'v6:' . bin2hex( substr( $bin, 0, 8 ) ) . '::/64';
			}
		}
		return 'v4:' . $ip;
	}

	/** The site's own date (Europe/Rome on her site): "until midnight" means her midnight. */
	private static function today(): string {
		return function_exists( 'wp_date' ) ? (string) wp_date( 'Ymd' ) : gmdate( 'Ymd' );
	}

	/** @param \WP_REST_Request $request */
	public static function handle( $request ): \WP_REST_Response {
		// 1. Only the site's own pages: a browser always sends Origin on a POST; "null" and a missing Origin are refused.
		$origin = strtolower( trim( (string) $request->get_header( 'origin' ) ) );
		if ( '' === $origin || 'null' === $origin || $origin !== self::site_origin() ) {
			return self::fail( 403, 'bad_origin' );
		}
		// 2. JSON only: a cross-site <form> can send text/plain or form-encoded, never application/json.
		$ctype = strtolower( trim( (string) $request->get_header( 'content_type' ) ) );
		if ( 'application/json' !== $ctype && 0 !== strpos( $ctype, 'application/json;' ) ) {
			return self::fail( 415, 'bad_content_type' );
		}

		$raw = (string) $request->get_body();
		if ( strlen( $raw ) > self::MAX_BODY_BYTES ) {
			return self::fail( 400, 'too_large' );
		}
		$data = json_decode( $raw, true );
		if ( ! is_array( $data ) || ( count( $data ) > 0 && array_keys( $data ) === range( 0, count( $data ) - 1 ) ) ) {
			return self::fail( 400, 'bad_json' );
		}
		$allowed = [ 'email', 'segno1', 'segno2', 'consenso', 'sito' ];
		if ( array_diff( array_map( 'strval', array_keys( $data ) ), $allowed ) ) {
			return self::fail( 400, 'unexpected_field' );
		}

		// Honeypot filled (or not even a string) = a bot. Answer like a success, charge nothing.
		if ( isset( $data['sito'] ) && ( ! is_string( $data['sito'] ) || '' !== $data['sito'] ) ) {
			return self::ok();
		}
		if ( true !== ( $data['consenso'] ?? null ) ) {
			return self::fail( 400, 'no_consent' );
		}
		$email = is_string( $data['email'] ?? null ) ? trim( $data['email'] ) : '';
		if ( '' === $email || strlen( $email ) > 254 || ! is_email( $email ) ) {
			return self::fail( 400, 'bad_email' );
		}
		$s1 = is_string( $data['segno1'] ?? null ) ? $data['segno1'] : '';
		$s2 = is_string( $data['segno2'] ?? null ) ? $data['segno2'] : '';
		if ( ! in_array( $s1, self::SIGNS, true ) || ! in_array( $s2, self::SIGNS, true ) ) {
			return self::fail( 400, 'bad_sign' );
		}

		// 3. Per IP FIRST, and charged for every valid request (NEW-2): once an IP is out of requests, every address
		//    answers 429 alike, so nobody can learn whether a given address was used today.
		$ip  = isset( $_SERVER['REMOTE_ADDR'] ) && is_string( $_SERVER['REMOTE_ADDR'] ) ? $_SERVER['REMOTE_ADDR'] : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- hashed, never stored or printed
		$kip = 'amata_tn_nl_ip_' . substr( hash_hmac( 'sha256', self::client_key( $ip ), wp_salt( 'nonce' ) ), 0, 20 );
		$nip = (int) get_transient( $kip );
		if ( $nip >= self::PER_IP_PER_HOUR ) {
			return self::fail( 429, 'rate_limited' );
		}
		set_transient( $kip, $nip + 1, HOUR_IN_SECONDS );

		// 4. Per mailbox: one confirmation mail a day. A repeat answers 200 like a first request.
		$krcpt = 'amata_tn_nl_rcpt_' . substr( hash_hmac( 'sha256', self::mailbox_key( $email ), wp_salt( 'nonce' ) ), 0, 24 );
		if ( get_transient( $krcpt ) ) {
			return self::ok();
		}

		// 5. The hard daily ceiling (decision 46): at or above it, refuse until midnight and raise the notice.
		$kday = 'amata_tn_nl_day_' . self::today();
		$nday = (int) get_transient( $kday );
		if ( $nday >= self::DAILY_CEILING ) {
			self::raise_alarm( $nday );
			return self::fail( 429, 'daily_limit' );
		}

		$body = [
			'email'          => $email,
			'attributes'     => [
				'SEGNO_1' => $s1,
				'SEGNO_2' => $s2,
			],
			'includeListIds' => [ self::positive_id( AMATA_TN_BREVO_LIST_ID ) ],
			'templateId'     => self::positive_id( AMATA_TN_BREVO_DOI_TEMPLATE ),
			'redirectionUrl' => home_url( '/compatibilita-di-coppia/' ),
		];
		$res = wp_remote_post(
			self::api_base() . '/contacts/doubleOptinConfirmation',
			[
				'timeout'     => self::BREVO_TIMEOUT_S,
				'redirection' => 0,
				'headers'     => [
					'api-key'      => self::key(),
					'accept'       => 'application/json',
					'content-type' => 'application/json',
				],
				'body'        => wp_json_encode( $body ),
			]
		);
		if ( is_wp_error( $res ) ) {
			return self::fail( 502, 'upstream_unreachable' );
		}
		$code     = (int) wp_remote_retrieve_response_code( $res );
		$accepted = $code >= 200 && $code < 300;
		if ( ! $accepted && 400 === $code ) {
			// An address already on the list: the same outcome for the visitor (no enumeration). Brevo does not
			// document this code for this endpoint (security review INFO-4): unverified until her key is in.
			$err      = json_decode( (string) wp_remote_retrieve_body( $res ), true );
			$accepted = is_array( $err ) && 'duplicate_parameter' === ( $err['code'] ?? '' );
		}
		if ( ! $accepted ) {
			return self::fail( 502, 'upstream_error' ); // NEW-5: nothing charged to the address, a retry can go through
		}
		// NEW-5: charged only now, after Brevo took it.
		set_transient( $krcpt, 1, DAY_IN_SECONDS );
		set_transient( $kday, $nday + 1, DAY_IN_SECONDS );
		if ( $nday + 1 >= self::DAILY_CEILING ) {
			self::raise_alarm( $nday + 1 );
		}
		return self::ok();
	}

	/** Brevo's address. Only a test rig (AMATA_TN_RIG === true in its wp-config) may point it elsewhere. */
	private static function api_base(): string {
		$base = 'https://api.brevo.com/v3';
		if ( defined( 'AMATA_TN_RIG' ) && true === AMATA_TN_RIG ) {
			$base = (string) apply_filters( 'amata_tn_brevo_api_base', $base );
		}
		return rtrim( $base, '/' );
	}

	/** At or above the ceiling, once per day: the notice an administrator sees in wp-admin. */
	private static function raise_alarm( int $count ): void {
		$a = get_option( self::ALARM_OPTION );
		if ( is_array( $a ) && ( $a['day'] ?? '' ) === self::today() ) {
			return; // already raised today
		}
		update_option( self::ALARM_OPTION, [ 'day' => self::today(), 'count' => $count ], false );
	}

	public static function alarm_notice(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$a = get_option( self::ALARM_OPTION );
		if ( ! is_array( $a ) || ( $a['day'] ?? '' ) !== self::today() ) {
			return;
		}
		printf(
			'<div class="notice notice-warning"><p>%s</p></div>',
			esc_html(
				sprintf(
					/* translators: %d: the daily ceiling */
					__( 'Calcolatore di compatibilità: oggi la casella newsletter ha raggiunto il limite di %d iscrizioni ed è chiusa fino a mezzanotte. Se non è una giornata di promozione, può essere un abuso: controlla le iscrizioni in Brevo.', 'amata-tema-natale' ),
					self::DAILY_CEILING
				)
			)
		);
	}
}
