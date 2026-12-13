<?php
/**
 * Approfondimenti — the placement → article link table.
 *
 * One rule is (planet?, sign?, house?) → url. Any of the three may be empty, which
 * means "qualsiasi". Resolution is per AXIS rather than winner-takes-all, because
 * Amata writes a separate article for a planet in the signs and for the same planet
 * in the houses, and a chart row carries both at once: Mercurio in Gemelli in Casa 4
 * deserves a link into each. A future, narrower article ("Mercurio in Gemelli in
 * Quarta Casa") simply outscores both without any code change.
 *
 * @package Amata\TemaNatale
 */

namespace Amata\TemaNatale;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Links {

	public const OPTION = 'amata_tn_links';

	/** Keys must match the frontend's BodyKey / SignKey exactly. */
	public const PLANETS = [
		'sun'     => 'Sole',
		'moon'    => 'Luna',
		'mercury' => 'Mercurio',
		'venus'   => 'Venere',
		'mars'    => 'Marte',
		'jupiter' => 'Giove',
		'saturn'  => 'Saturno',
		'uranus'  => 'Urano',
		'neptune' => 'Nettuno',
		'pluto'   => 'Plutone',
		'chiron'  => 'Chirone',
		'mean_lilith' => 'Lilith',
		'north_node'  => 'Nodo Nord',
		'south_node'  => 'Nodo Sud',
		'part_of_fortune' => 'Parte di Fortuna',
		'vertex'  => 'Vertex',
		'asc'     => 'Ascendente',
		'mc'      => 'Medio Cielo',
		'dc'      => 'Discendente',
		'ic'      => 'Fondo Cielo',
	];

	/**
	 * 0.8.9 (task 3786): the asteroids, keys = the frontend's AsteroidKey. A rule may name one as `planet`; with
	 * `conjunction` set it is a conjunction rule (Amata's 168 readings "Cerere congiunta all'Ascendente").
	 */
	public const ASTEROIDS = [
		'ceres'   => 'Cerere',
		'pallas'  => 'Pallade',
		'juno'    => 'Giunone',
		'vesta'   => 'Vesta',
		'eros'    => 'Eros',
		'psyche'  => 'Psiche',
		'amor'    => 'Amor',
		'sappho'  => 'Saffo',
		'cupido'  => 'Cupido',
		'hygiea'  => 'Igea',
		'astraea' => 'Astrea',
		'eris'    => 'Eris',
		'icarus'  => 'Icaro',
	];

	/**
	 * 0.8.9: the 34 fixed stars of the calculator, by their Swiss Ephemeris name EXACTLY as in
	 * frontend/src/data/fixed-stars.ts (`name`), with the Italian name it shows. A star rule always carries a
	 * `conjunction` too (Amata's 462 readings "Aldebaran congiunta all'Ascendente").
	 */
	public const STARS = [
		'Aldebaran'    => 'Aldebaran',
		'Regulus'      => 'Regulus',
		'Antares'      => 'Antares',
		'Fomalhaut'    => 'Fomalhaut',
		'Algol'        => 'Algol',
		'Alcyone'      => 'Alcyone',
		'Capella'      => 'Capella',
		'Sirius'       => 'Sirio',
		'Procyon'      => 'Procione',
		'Alkaid'       => 'Alkaid',
		'Algorab'      => 'Algorab',
		'Spica'        => 'Spica',
		'Arcturus'     => 'Arturo',
		'Alphecca'     => 'Alphecca',
		'Vega'         => 'Vega',
		'Deneb Algedi' => 'Deneb Algedi',
		'Achernar'     => 'Achernar',
		'Acrux'        => 'Acrux',
		'Altair'       => 'Altair',
		'Bellatrix'    => 'Bellatrix',
		'Betelgeuse'   => 'Betelgeuse',
		'Canopus'      => 'Canopo',
		'Castor'       => 'Castore',
		'Pollux'       => 'Polluce',
		'Denebola'     => 'Denebola',
		'El Nath'      => 'El Nath',
		'Hamal'        => 'Hamal',
		'Markab'       => 'Markab',
		'Mirach'       => 'Mirach',
		'Polaris'      => 'Polare',
		'Rigel'        => 'Rigel',
		'Scheat'       => 'Scheat',
		'Vindemiatrix' => 'Vindemiatrice',
		'Zosma'        => 'Zosma',
	];

	/**
	 * 0.8.9: the `planet` value stored on a fixed-star row. Not a key of PLANETS, so 0.8.8's frontend (which knows
	 * nothing of `f`) can never match it; for_frontend() does not send it (the row carries `f`).
	 */
	public const STAR_MARKER = 'fixed_star';

	/** 0.8.9: what an asteroid or a star can be in conjunction with: the four angles and the ten planets. */
	public const TARGETS = [
		'asc'     => 'Ascendente',
		'dc'      => 'Discendente',
		'mc'      => 'Medio Cielo',
		'ic'      => 'Fondo Cielo',
		'sun'     => 'Sole',
		'moon'    => 'Luna',
		'mercury' => 'Mercurio',
		'venus'   => 'Venere',
		'mars'    => 'Marte',
		'jupiter' => 'Giove',
		'saturn'  => 'Saturno',
		'uranus'  => 'Urano',
		'neptune' => 'Nettuno',
		'pluto'   => 'Plutone',
	];

	public const SIGNS = [
		'aries'       => 'Ariete',
		'taurus'      => 'Toro',
		'gemini'      => 'Gemelli',
		'cancer'      => 'Cancro',
		'leo'         => 'Leone',
		'virgo'       => 'Vergine',
		'libra'       => 'Bilancia',
		'scorpio'     => 'Scorpione',
		'sagittarius' => 'Sagittario',
		'capricorn'   => 'Capricorno',
		'aquarius'    => 'Acquario',
		'pisces'      => 'Pesci',
	];

	/**
	 * All stored rules, already sanitised on the way in.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public static function get(): array {
		$raw = get_option( self::OPTION, [] );
		return is_array( $raw ) ? $raw : [];
	}

	/**
	 * @param array<int,array<string,mixed>> $rules
	 */
	public static function save( array $rules ): void {
		update_option( self::OPTION, self::sanitize( $rules ), false );
	}

	/**
	 * Reject anything not on the allowlists. An unknown planet or sign key would be
	 * dead weight the frontend can never match, and a url with an unexpected scheme
	 * is how a settings screen becomes an XSS vector.
	 *
	 * @param mixed $raw
	 * @return array<int,array<string,mixed>>
	 */
	public static function sanitize( $raw ): array {
		if ( ! is_array( $raw ) ) {
			return [];
		}

		$clean = [];
		foreach ( $raw as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}

			$url = isset( $row['url'] ) ? esc_url_raw( trim( (string) $row['url'] ), [ 'http', 'https' ] ) : '';
			if ( '' === $url ) {
				continue; // a rule with no destination is not a rule
			}

			$planet = isset( $row['planet'] ) ? sanitize_key( $row['planet'] ) : '';
			$sign   = isset( $row['sign'] ) ? sanitize_key( $row['sign'] ) : '';
			$house  = isset( $row['house'] ) ? (int) $row['house'] : 0;
			// 0.8.9: the conjunction target and the fixed star (exact names: they carry capitals and spaces)
			$conj = isset( $row['conjunction'] ) && is_scalar( $row['conjunction'] ) ? sanitize_key( (string) $row['conjunction'] ) : '';
			$star = isset( $row['star'] ) && is_scalar( $row['star'] ) ? trim( (string) $row['star'] ) : '';

			if ( self::STAR_MARKER === $planet && '' !== $star ) {
				$planet = ''; // a star row read back from the table or an exported CSV
			}
			if ( '' !== $planet && ! isset( self::PLANETS[ $planet ] ) && ! isset( self::ASTEROIDS[ $planet ] ) ) {
				continue;
			}
			if ( '' !== $sign && ! isset( self::SIGNS[ $sign ] ) ) {
				continue;
			}
			if ( $house < 0 || $house > 12 ) {
				$house = 0;
			}
			// An unknown target or star drops the row: it must never fall back to a planet rule that matches
			// placements it was not written for.
			if ( '' !== $conj && ! isset( self::TARGETS[ $conj ] ) ) {
				continue;
			}
			if ( '' !== $star && ! isset( self::STARS[ $star ] ) ) {
				continue;
			}
			if ( '' !== $star ) {
				// a star rule is a conjunction rule of a star, and nothing else
				if ( '' === $conj || '' !== $planet ) {
					continue;
				}
			} elseif ( '' !== $conj && ! isset( self::ASTEROIDS[ $planet ] ) ) {
				continue; // a conjunction belongs to an asteroid (or, above, a star)
			} elseif ( '' === $conj && isset( self::ASTEROIDS[ $planet ] ) ) {
				continue; // an asteroid has readings for its conjunctions only (README: no sign or house readings)
			}
			if ( '' !== $conj ) {
				$sign  = ''; // a conjunction reading is not about a sign or a house
				$house = 0;
			}
			if ( '' !== $star ) {
				// stored with a planet key no 0.8.8 or older can ever match: should the plugin be rolled back
				// without the undo, these rows stay inert instead of becoming "any planet" links (BUILD-NOTES §Undo)
				$planet = self::STAR_MARKER;
			}

			$clean[] = [
				'planet'      => $planet,
				'sign'        => $sign,
				'house'       => $house,
				'url'         => $url,
				'label'       => isset( $row['label'] ) ? sanitize_text_field( (string) $row['label'] ) : '',
				'post_id'     => isset( $row['post_id'] ) ? absint( $row['post_id'] ) : 0,
				'conjunction' => $conj,
				'star'        => $star,
			];
		}

		return $clean;
	}

	/** Transient holding the dead-url scan: the table's url hash plus the result. */
	private const DEAD_CACHE = 'amata_tn_dead_v2';

	/**
	 * Base urls in the table that point at something NOT publicly readable.
	 *
	 * A rule can outlive the post behind it — an article held back as a draft, one
	 * later trashed, a slug typed by hand. Linking a visitor into a 404 is worse than
	 * showing no link at all, and it has already happened once on this project, so the
	 * check lives here rather than in whoever builds the table.
	 *
	 * 0.6.0 (#2688): 0.4–0.5.4 resolved each url with url_to_postid() alone, which
	 * answers 0 for a DRAFT's pretty url (it only matches published posts), and 0 meant
	 * "cannot tell, keep it" — so the draft "Mercurio nelle case" (11701) stayed linked
	 * and 404'd. A url is now dead when the rule's own post_id is not published, or when
	 * its path names a post or page of any status other than publish (a draft, pending,
	 * private, scheduled or trashed one). Off-site urls are trusted as before; a local
	 * url that resolves to nothing at all (a term archive, a custom rewrite) is kept, as
	 * before, because guessing would hide working links.
	 *
	 * 0.8.9 (QA L4): a published article behind a password counts as dead too, the test the passages route
	 * and the star links already use (Passages::published_post): a reader sent there meets a password form.
	 *
	 * Cached against a hash of the table, so a normal page load does no lookups; a table
	 * edit changes the hash, and any post changing status clears the cache (Plugin), so
	 * publishing a held-back article brings its links back without waiting an hour.
	 *
	 * @return array<string,true> keyed by base url
	 */
	private static function dead_urls(): array {
		$rules = self::get();
		if ( empty( $rules ) ) {
			return [];
		}

		$hash   = md5( (string) wp_json_encode( array_map( static fn( $r ) => [ $r['url'], $r['post_id'] ?? 0 ], $rules ) ) );
		$cached = get_transient( self::DEAD_CACHE );
		if ( is_array( $cached ) && isset( $cached['hash'], $cached['dead'] ) && $cached['hash'] === $hash && is_array( $cached['dead'] ) ) {
			return $cached['dead'];
		}

		$dead = [];
		$seen = [];
		foreach ( $rules as $r ) {
			$base = strtok( $r['url'], '#' );
			$pid  = isset( $r['post_id'] ) ? absint( $r['post_id'] ) : 0;
			// the rule's own post id is the surest witness: a draft keeps its id, not always its slug
			if ( $pid && ( 'publish' !== get_post_status( $pid ) || '' !== (string) get_post_field( 'post_password', $pid ) ) ) {
				$dead[ $base ] = true;
			}
			if ( isset( $seen[ $base ] ) ) {
				continue;
			}
			$seen[ $base ] = true;
			$live = self::local_post_is_published( $base );
			if ( false === $live || ( true === $live && self::local_post_has_password( $base ) ) ) {
				$dead[ $base ] = true;
			}
		}

		set_transient( self::DEAD_CACHE, [ 'hash' => $hash, 'dead' => $dead ], HOUR_IN_SECONDS );
		return $dead;
	}

	/** 0.8.9 (QA L4): does a LOCAL url name a post that sits behind a password? Unresolvable = no (kept, as above). */
	private static function local_post_has_password( string $url ): bool {
		$url = self::as_local_url( $url );
		$id  = '' !== $url ? url_to_postid( $url ) : 0;
		return $id > 0 && '' !== (string) get_post_field( 'post_password', $id );
	}

	/** Forget the dead-url scan (any post changed status, or was saved: its password may have changed). */
	public static function flush_dead_cache(): void {
		delete_transient( self::DEAD_CACHE );
	}

	/**
	 * Is a LOCAL url a published post or page?
	 *
	 * @return bool|null true = published · false = a post/page that exists but is not
	 *                   published (draft, pending, private, future, trash) · null = not a
	 *                   local post url we can resolve (off-site, home, term archive, …)
	 */
	public static function local_post_is_published( string $url ): ?bool {
		$home = home_url();
		$url  = self::as_local_url( $url );
		if ( '' === $url || 0 !== strpos( $url, $home ) ) {
			return null; // off-site links are none of our business
		}

		$post_id = url_to_postid( $url );
		if ( $post_id ) {
			return 'publish' === get_post_status( $post_id );
		}

		// url_to_postid() matches published posts only: look the path up at any status.
		$path      = trim( (string) wp_parse_url( $url, PHP_URL_PATH ), '/' );
		$home_path = trim( (string) wp_parse_url( $home, PHP_URL_PATH ), '/' );
		if ( '' !== $home_path && 0 === strpos( $path, $home_path ) ) {
			$path = trim( substr( $path, strlen( $home_path ) ), '/' );
		}
		if ( '' === $path ) {
			return null; // the home page
		}
		$types = array_values( get_post_types( [ 'public' => true ] ) );
		$post  = get_page_by_path( $path, OBJECT, $types );
		if ( ! $post instanceof \WP_Post ) {
			// wp_trash_post() renames the slug to "<slug>__trashed"
			$post = get_page_by_path( $path . '__trashed', OBJECT, $types );
		}
		if ( $post instanceof \WP_Post ) {
			return 'publish' === $post->post_status;
		}
		return null;
	}

	/**
	 * A page an Elementor setting points at (the ascendant widget's reading pages,
	 * 0.6.0): kept only when it is off-site or a PUBLISHED local post or page. Stricter
	 * than the table on purpose — the setting names one page, and a page that cannot be
	 * resolved (not created yet, slug mistyped) must not become a link at all.
	 */
	public static function is_live_setting_url( string $url ): bool {
		$url = trim( $url );
		if ( '' === $url ) {
			return false;
		}
		$base = self::as_local_url( (string) strtok( $url, '#' ) );
		if ( 0 !== strpos( $base, home_url() ) ) {
			return true;
		}
		return true === self::local_post_is_published( $base );
	}

	/**
	 * A url that names THIS site — "/path/", "//host/path/" or the other scheme or www-form of the
	 * home host — rewritten onto home_url(), so it is checked as local. Anything else is returned as is.
	 */
	private static function as_local_url( string $url ): string {
		$url = trim( $url );
		if ( '' === $url ) {
			return '';
		}
		if ( '/' === $url[0] && ( ! isset( $url[1] ) || ( '/' !== $url[1] && '\\' !== $url[1] ) ) ) {
			return home_url( $url );
		}
		// 0.6.2 (security review INFO-7): a browser reads /\host, \\host and \/host as //host (WHATWG: a backslash is a
		// slash in http(s) urls), so THIS site's host written that way is checked as local too. Another
		// host stays off-site, and the original string is what is returned for it.
		$probe = preg_match( '#^[/\\\\]{2}#', $url ) ? '//' . substr( $url, 2 ) : $url;
		$parts = wp_parse_url( 0 === strpos( $probe, '//' ) ? 'https:' . $probe : $probe );
		$host  = strtolower( (string) ( $parts['host'] ?? '' ) );
		$home  = strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) );
		if ( '' === $host || preg_replace( '/^www\./', '', $host ) !== preg_replace( '/^www\./', '', $home ) ) {
			return $url;
		}
		$path = ( $parts['path'] ?? '/' ) . ( isset( $parts['query'] ) ? '?' . $parts['query'] : '' ) . ( isset( $parts['fragment'] ) ? '#' . $parts['fragment'] : '' );
		$home_path = (string) wp_parse_url( home_url(), PHP_URL_PATH );
		if ( '' !== $home_path && 0 === strpos( $path, $home_path ) ) {
			$path = substr( $path, strlen( rtrim( $home_path, '/' ) ) );
		}
		return home_url( $path );
	}

	/**
	 * Compact payload for the browser. Empty fields are dropped so the JSON that ships
	 * on every calculator page stays small — the full table is ~180 rows.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public static function for_frontend(): array {
		$dead = self::dead_urls();
		$out  = [];
		foreach ( self::get() as $r ) {
			if ( isset( $dead[ strtok( $r['url'], '#' ) ] ) ) {
				continue;
			}
			$row = [ 'u' => $r['url'] ];
			if ( ! empty( $r['planet'] ) && self::STAR_MARKER !== $r['planet'] ) {
				$row['p'] = $r['planet'];
			}
			if ( ! empty( $r['sign'] ) ) {
				$row['s'] = $r['sign'];
			}
			if ( ! empty( $r['house'] ) ) {
				$row['h'] = (int) $r['house'];
			}
			if ( ! empty( $r['label'] ) ) {
				$row['l'] = $r['label'];
			}
			// 0.8.9: c = conjunction target, f = fixed star (task 3786; README "Data format")
			if ( ! empty( $r['conjunction'] ) ) {
				$row['c'] = $r['conjunction'];
			}
			if ( ! empty( $r['star'] ) ) {
				$row['f'] = $r['star'];
			}
			$out[] = $row;
		}
		return $out;
	}

	/** Transient: the star → article map for the star table ([ 'hash' => …, 'map' => … ]). */
	private const STAR_CACHE = 'amata_tn_star_articles_v1';

	/**
	 * 0.8.9: each fixed star that has a live article → { u: article url, t: its title }, for the star table on
	 * the calculator page (localised with the page, so no request on page view). The article is the one Amata's
	 * star rules point at; only a published, public, not password-protected post counts (the same test the
	 * passages route uses). A star with no such article (Zosma) is simply absent.
	 *
	 * @return array<string,array{u:string,t:string}>
	 */
	public static function star_articles(): array {
		$rows = array_values( array_filter( self::for_frontend(), static fn( $r ) => ! empty( $r['f'] ) ) );
		if ( ! $rows ) {
			return [];
		}
		$hash   = md5( (string) wp_json_encode( $rows ) );
		$cached = get_transient( self::STAR_CACHE );
		if ( is_array( $cached ) && isset( $cached['hash'], $cached['map'] ) && $cached['hash'] === $hash && is_array( $cached['map'] ) ) {
			return $cached['map'];
		}
		$bases = [];
		foreach ( $rows as $r ) {
			if ( ! isset( $bases[ $r['f'] ] ) ) {
				$bases[ $r['f'] ] = (string) strtok( $r['u'], '#' );
			}
		}
		$map = [];
		foreach ( array_keys( self::STARS ) as $name ) { // the calculator's order
			if ( ! isset( $bases[ $name ] ) ) {
				continue;
			}
			$post = Passages::published_post( $bases[ $name ] );
			if ( ! $post ) {
				continue;
			}
			$map[ $name ] = [
				'u' => esc_url_raw( (string) get_permalink( $post ) ),
				't' => html_entity_decode( wp_strip_all_tags( get_the_title( $post ) ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ),
			];
		}
		set_transient( self::STAR_CACHE, [ 'hash' => $hash, 'map' => $map ], HOUR_IN_SECONDS );
		return $map;
	}

	/** Forget the star → article map (a post changed status or was saved: its title or status may differ). */
	public static function flush_star_cache(): void {
		delete_transient( self::STAR_CACHE );
	}

	/* ------------------------------------------------------------------------------------------------------- */
	/* 0.8.9 — the one-time seed of Amata's conjunction readings (168 asteroid + 462 star rules)               */
	/* ------------------------------------------------------------------------------------------------------- */

	/** Option: the seed that has run (its id). Autoloaded, so the check on every request is free. */
	public const SEED_FLAG = 'amata_tn_seed_conjunctions';
	/** Bump only for a NEW set of rows; the same id never runs twice. */
	public const SEED_ID = '0.8.9-conjunctions-1';
	/** Option: the urls of the rows the seed added (not autoloaded); the undo removes only these. */
	public const SEED_ADDED = 'amata_tn_seed_added';
	/** Option used as a lock while the seed runs (add_option fails when it exists: one writer). */
	private const SEED_LOCK = 'amata_tn_seed_lock';
	/** The rows, shipped with the plugin. */
	public const SEED_FILE = 'includes/data/conjunction-rules.json';

	/**
	 * Add Amata's conjunction rules to the table, once (on the first request after 0.8.9 is installed: a
	 * bridge install activates silently, so no activation hook runs). Additive only: a row whose url is
	 * already in the table is skipped, and no existing row is changed, moved or removed. Urls are stored on
	 * this site's own address (home_url() + the article path), which on amatagioviale.it is exactly the
	 * address in the map. Undo: Links::unseed() (BUILD-NOTES, "Undo the seed").
	 *
	 * @return array{ran:bool,added:int,skipped:int,reason?:string}
	 */
	public static function maybe_seed(): array {
		if ( self::seed_settled() ) {
			return [ 'ran' => false, 'added' => 0, 'skipped' => 0, 'reason' => 'done' ];
		}
		global $wpdb;
		// the urls are written with home_url(), once, by whatever anonymous request comes first. Only seed when this
		// request's home_url() is the home stored in the database: a host that derives WP_HOME from the request's
		// Host header, or a filter that varies home_url() per request (a language prefix), must not get its
		// per-request value baked into 630 permanent links. A mismatch writes nothing and a later request seeds.
		$stored = (string) $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM `{$wpdb->options}` WHERE option_name = %s", 'home' ) );
		if ( '' === $stored || untrailingslashit( set_url_scheme( $stored, 'https' ) ) !== untrailingslashit( set_url_scheme( home_url(), 'https' ) ) ) {
			return [ 'ran' => false, 'added' => 0, 'skipped' => 0, 'reason' => 'home_url() is not the stored home on this request' ];
		}
		// one writer: concurrent first requests after the install must not both seed. add_option() is NOT a lock
		// (existence check, then INSERT ... ON DUPLICATE KEY UPDATE: two requests can both "add" it), so the row is
		// taken with INSERT IGNORE, as core's WP_Upgrader::create_lock() does: exactly one request inserts it.
		$took = $wpdb->query( $wpdb->prepare( "INSERT IGNORE INTO `{$wpdb->options}` ( `option_name`, `option_value`, `autoload` ) VALUES ( %s, %s, 'off' ) /* LOCK */", self::SEED_LOCK, (string) time() ) );
		if ( ! $took ) {
			$since = (int) $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM `{$wpdb->options}` WHERE option_name = %s", self::SEED_LOCK ) );
			if ( $since > 0 && time() - $since < 300 ) {
				return [ 'ran' => false, 'added' => 0, 'skipped' => 0, 'reason' => 'locked' ];
			}
			// a stale lock (a crashed request): take it only if it is still the stale value we read
			$took = $wpdb->query( $wpdb->prepare( "UPDATE `{$wpdb->options}` SET option_value = %s WHERE option_name = %s AND option_value = %s", (string) time(), self::SEED_LOCK, (string) $since ) );
			if ( ! $took ) {
				return [ 'ran' => false, 'added' => 0, 'skipped' => 0, 'reason' => 'locked' ];
			}
		}
		wp_cache_delete( self::SEED_LOCK, 'options' );
		// the flag again, from the database: this request may have read it before another one finished the seed
		$flag = (string) $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM `{$wpdb->options}` WHERE option_name = %s", self::SEED_FLAG ) );
		if ( 0 === strpos( $flag, self::SEED_ID ) ) {
			delete_option( self::SEED_LOCK );
			return [ 'ran' => false, 'added' => 0, 'skipped' => 0, 'reason' => 'done' ];
		}
		try {
			$seed = self::seed_rows();
			if ( null === $seed ) {
				// recorded, so a broken file costs one attempt, not two writes on every request; delete the
				// option to try again once the file is fixed
				update_option( self::SEED_FLAG, self::SEED_ID . ' failed: seed file unreadable', true );
				return [ 'ran' => false, 'added' => 0, 'skipped' => 0, 'reason' => 'seed file unreadable' ];
			}
			$rules = self::get();
			$have  = [];
			foreach ( $rules as $r ) {
				$have[ (string) $r['url'] ] = true;
			}
			$add     = [];
			$skipped = 0;
			foreach ( $seed as $row ) {
				if ( isset( $have[ $row['url'] ] ) ) {
					$skipped++;
					continue;
				}
				$have[ $row['url'] ] = true;
				$add[]               = $row;
			}
			$clean = self::sanitize( $add );
			if ( count( $clean ) !== count( $add ) ) {
				// a row the plugin itself ships failed its own rules: write nothing, say so (and once only)
				update_option( self::SEED_FLAG, self::SEED_ID . ' failed: seed rows invalid', true );
				return [ 'ran' => false, 'added' => 0, 'skipped' => $skipped, 'reason' => 'seed rows invalid' ];
			}
			// exactly what this seed added, so the undo removes these rows and never one she typed in herself.
			// Recorded BEFORE the table write and never shrunk: a request that dies between the two writes, or a
			// later attempt that finds every row already there, must not leave the undo with an empty list.
			$prior = get_option( self::SEED_ADDED, [] );
			$prior = is_array( $prior ) ? array_values( array_filter( $prior, 'is_string' ) ) : [];
			update_option( self::SEED_ADDED, array_values( array_unique( array_merge( $prior, array_column( $clean, 'url' ) ) ) ), false );
			if ( $clean ) {
				update_option( self::OPTION, array_merge( $rules, $clean ), false ); // already clean, in table order
			}
			update_option( self::SEED_FLAG, self::SEED_ID, true );
			self::flush_dead_cache();
			self::flush_star_cache();
			Passages::flush();
			return [ 'ran' => true, 'added' => count( $clean ), 'skipped' => $skipped ];
		} finally {
			delete_option( self::SEED_LOCK );
		}
	}

	/** True once this seed has run, failed or been undone: nothing more to do on a request. */
	public static function seed_settled(): bool {
		return 0 === strpos( (string) get_option( self::SEED_FLAG, '' ), self::SEED_ID );
	}

	/**
	 * The shipped rows as table rows on this site's address; null if the file is missing or malformed.
	 *
	 * @return array<int,array<string,mixed>>|null
	 */
	public static function seed_rows(): ?array {
		$file = AMATA_TN_DIR . self::SEED_FILE;
		$raw  = is_readable( $file ) ? file_get_contents( $file ) : false; // phpcs:ignore WordPress.WP.AlternativeFunctions
		$data = false === $raw ? null : json_decode( (string) $raw, true );
		if ( ! is_array( $data ) || ! isset( $data['rules'] ) || ! is_array( $data['rules'] ) ) {
			return null;
		}
		$out = [];
		foreach ( $data['rules'] as $r ) {
			if ( ! is_array( $r ) || ! isset( $r['path'], $r['c'] ) || ! is_string( $r['path'] ) || 0 !== strpos( $r['path'], '/' ) || 0 === strpos( $r['path'], '//' ) ) {
				return null;
			}
			$out[] = [
				'planet'      => isset( $r['p'] ) ? (string) $r['p'] : '',
				'star'        => isset( $r['f'] ) ? (string) $r['f'] : '',
				'conjunction' => (string) $r['c'],
				'sign'        => '',
				'house'       => 0,
				'url'         => home_url( $r['path'] ),
				'label'       => isset( $r['l'] ) ? (string) $r['l'] : '',
				'post_id'     => isset( $r['post_id'] ) ? absint( $r['post_id'] ) : 0,
			];
		}
		return $out;
	}

	/**
	 * Undo the seed: remove exactly the conjunction rows the seed added (their urls are in SEED_ADDED), keep every
	 * other row (her own, and any she added afterwards). The flag then reads "<id> undone", so the seed does NOT
	 * come back on the next request; to seed again, delete the option amata_tn_seed_conjunctions. Not wired to any
	 * screen: run it from WP-CLI (`wp eval 'var_dump( \Amata\TemaNatale\Links::unseed() );'`) or a reviewed
	 * one-off. Run it BEFORE rolling the plugin back to 0.8.8 (BUILD-NOTES, "Undo"). Returns the rows removed.
	 */
	public static function unseed(): int {
		$added = get_option( self::SEED_ADDED, [] );
		$urls  = [];
		foreach ( is_array( $added ) ? $added : [] as $u ) {
			if ( is_string( $u ) ) {
				$urls[ $u ] = true;
			}
		}
		$keep    = [];
		$removed = 0;
		foreach ( self::get() as $r ) {
			if ( ! empty( $r['conjunction'] ) && isset( $urls[ (string) $r['url'] ] ) ) {
				unset( $urls[ (string) $r['url'] ] ); // one row per url, as the seed added it
				$removed++;
				continue;
			}
			$keep[] = $r;
		}
		update_option( self::OPTION, $keep, false );
		delete_option( self::SEED_ADDED );
		update_option( self::SEED_FLAG, self::SEED_ID . ' undone', true );
		self::flush_dead_cache();
		self::flush_star_cache();
		Passages::flush();
		return $removed;
	}

	/**
	 * Distinct articles behind the rules, for the server-rendered index block.
	 *
	 * The in-chart links are painted by JavaScript only after a visitor submits the
	 * form, so a crawler never sees them. This list is plain markup in the page and
	 * is the only part of the feature Google can actually follow.
	 *
	 * @return array<int,array{url:string,label:string}>
	 */
	public static function articles(): array {
		$dead = self::dead_urls();
		$seen = [];
		foreach ( self::get() as $r ) {
			// 0.8.9: the asteroid and star conjunction rules stay out of this list (their label is a heading, not the
			// article's name); they are listed in their own two groups below it: conjunction_articles().
			if ( ! empty( $r['conjunction'] ) ) {
				continue;
			}
			$base = strtok( $r['url'], '#' );
			if ( isset( $dead[ $base ] ) ) {
				continue;
			}
			$label = '' !== $r['label'] ? $r['label'] : $base;
			if ( ! isset( $seen[ $base ] ) ) {
				$seen[ $base ] = [ 'url' => $base, 'label' => $label ];
			}
		}
		$list = array_values( $seen );
		usort( $list, static fn( $a, $b ) => strcmp( $a['label'], $b['label'] ) );
		return $list;
	}

	/**
	 * 0.8.9: the articles behind the conjunction rules, for the index block's two groups under the list above
	 * (owner, 2026-12-12): one entry per article (an article carries 14 readings), named by the asteroid's or the
	 * star's Italian name as the calculator shows it, A-Z. Same dead-link test as articles().
	 *
	 * @return array{asteroids: array<int,array{url:string,label:string}>, stars: array<int,array{url:string,label:string}>}
	 */
	public static function conjunction_articles(): array {
		$dead = self::dead_urls();
		$seen = [ 'asteroids' => [], 'stars' => [] ];
		foreach ( self::get() as $r ) {
			if ( empty( $r['conjunction'] ) || empty( $r['url'] ) ) {
				continue;
			}
			$star = (string) ( $r['star'] ?? '' );
			if ( '' !== $star ) {
				if ( ! isset( self::STARS[ $star ] ) ) {
					continue;
				}
				$group = 'stars';
				$label = self::STARS[ $star ];
			} else {
				$planet = (string) ( $r['planet'] ?? '' );
				if ( ! isset( self::ASTEROIDS[ $planet ] ) ) {
					continue;
				}
				$group = 'asteroids';
				$label = self::ASTEROIDS[ $planet ];
			}
			$base = strtok( (string) $r['url'], '#' );
			if ( false === $base || '' === $base || isset( $dead[ $base ] ) || isset( $seen[ $group ][ $base ] ) ) {
				continue;
			}
			$seen[ $group ][ $base ] = [ 'url' => $base, 'label' => $label ];
		}
		$out = [];
		foreach ( $seen as $group => $items ) {
			$list = array_values( $items );
			usort( $list, static fn( $a, $b ) => strcmp( $a['label'], $b['label'] ) );
			$out[ $group ] = $list;
		}
		return $out;
	}
}
