<?php
/**
 * Amata's own passages for the printable reading (0.8.5, "Stampa o salva in PDF").
 *
 * GET /wp-json/amata-tn/v1/passaggi — public, read-only. It answers the WHOLE map, the same for every
 * visitor: one entry per Approfondimenti rule whose url carries an #anchor and whose article is
 * published, keyed by the rule's url EXACTLY as the browser received it (Links::for_frontend() 'u').
 * The browser resolves the placements of the chart it drew and picks its passages out of the map, so
 * nothing about the reader (no birth data, no placement, no name) is ever sent: the route takes no
 * parameters and ignores any it is given.
 *
 * A passage = the anchored heading's section of the article: from the heading with that id to the next
 * heading of the same or a higher level. Rendered with WordPress core formatting only (blocks or
 * wpautop, texturize; shortcodes are stripped, never run; no third-party the_content filters, so no
 * share buttons, ads or forms slip in), then cut to a small allow-list with wp_kses.
 *
 * Which articles count is decided by Links::for_frontend(): the dead-link logic there (a rule whose
 * post is a draft, private, scheduled or trashed) is reused, so the print never quotes an article the
 * site does not show. A post that is password-protected is skipped here as well.
 *
 * Cost: built once into a transient (keyed by a hash of the table), flushed when any post changes status
 * and when a post of any viewable type is saved. A map whose articles were saved while it was being built
 * answers that one request but is never stored (security review L1). One request per print, never per page view:
 * the browser asks only after the visitor opens the print panel or prints.
 *
 * Response:
 *   {
 *     "version": 1,
 *     "passages": {
 *       "<rule url, e.g. https://www.amatagioviale.it/venere-nei-segni/#venere-in-ariete>": {
 *         "title":  "Venere in Ariete",                         // the heading's text, plain
 *         "html":   "<p>…</p>",                                 // allow-listed HTML
 *         "source": { "title": "Venere nei segni",                 // the rule's label, else the post title
 *                     "url": "https://www.amatagioviale.it/venere-nei-segni/" }
 *       }, …
 *     },
 *     "stars": {                                                   // 0.8.9, additive (task 3786)
 *       "Aldebaran": { "url": "https://www.amatagioviale.it/aldebaran-stella-fissa/",
 *                      "title": "…",                              // the article's title, plain
 *                      "excerpt": "…" }, …                        // its Rank Math description, else its excerpt
 *     }
 *   }
 *
 * 0.8.9 (task 3786): the link table also holds Amata's conjunction readings (an asteroid or a fixed star
 * "congiunta a" an angle or a planet, rules with `c`). They become passages like any other rule; their
 * source line names the ARTICLE by its post title (the rule's label is the reading's own heading). `stars`
 * lists each fixed star whose article is published and public, keyed by the star's Swiss Ephemeris name,
 * with the same field names as sky3d's star-articles.json. `version` stays 1: every 0.8.8 key is unchanged.
 *
 * @package Amata\TemaNatale
 */

namespace Amata\TemaNatale;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Passages {

	public const NS    = 'amata-tn/v1';
	public const ROUTE = '/passaggi';

	/** Transient: [ 'hash' => table hash, 'data' => the response body ]. */
	private const CACHE = 'amata_tn_passages_v2'; // 0.8.9: the answer gained `stars`
	private const CACHE_TTL = 12 * HOUR_IN_SECONDS;
	/** 0.8.7: the option flush() bumps; part of version() */
	private const REV = 'amata_tn_passages_rev';

	/** A passage longer than this is cut after the block that reaches it (a runaway last section). */
	private const MAX_WORDS = 350;

	/** Browsers and proxies may keep the answer this long: it is public and the same for everyone. */
	private const MAX_AGE = 600;

	/** What survives in a passage. Links print as text; nothing else (no images, iframes, scripts, styles). */
	private const ALLOWED = [
		'p'      => [],
		'br'     => [],
		'strong' => [],
		'b'      => [],
		'em'     => [],
		'i'      => [],
		'ul'     => [],
		'ol'     => [],
		'li'     => [],
		'a'      => [ 'href' => true ],
	];

	public static function init(): void {
		add_action( 'rest_api_init', [ self::class, 'register_route' ] );
		// a target article edited (its text may have changed): forget the built map
		add_action( 'save_post', [ self::class, 'on_save_post' ], 10, 2 );
		// the print copy for the browser: a second global beside AmataTemaNatale, printed only where the
		// calculator script is enqueued (after Assets::register, which runs at the default priority)
		add_action( 'wp_enqueue_scripts', [ self::class, 'localize' ], 11 );
	}

	public static function register_route(): void {
		register_rest_route(
			self::NS,
			self::ROUTE,
			[
				'methods'             => 'GET',
				'callback'            => [ self::class, 'respond' ],
				'permission_callback' => '__return_true', // public content only, the same for everyone
				'args'                => [],
			]
		);
	}

	/**
	 * @param \WP_REST_Request $request unused on purpose: the route takes no input
	 */
	public static function respond( $request ): \WP_REST_Response {
		$response = new \WP_REST_Response( self::get_map(), 200 );
		$response->header( 'Cache-Control', 'public, max-age=' . self::MAX_AGE );
		$response->header( 'X-Robots-Tag', 'noindex' );
		return $response;
	}

	/** Forget the built map (any post changed status, or a target article was saved). */
	public static function flush(): void {
		delete_transient( self::CACHE );
		// 0.8.7: a new passages version, so the browser asks for a new url (the host caches JSON for a year)
		// a random token, not the time: the version is public and a time could be recovered from its hash
		update_option( self::REV, wp_generate_password( 16, false, false ), true );
	}

	/**
	 * 0.8.7: the passages version the page hands to the browser, which asks for passaggi?v=<this>. The route
	 * ignores v; it only makes the url change when the answer can have changed (a post saved or changing
	 * status, the link table edited, a plugin update), so a cache that keeps JSON for a year never serves old
	 * passages. The same value for every visitor: never reader data. 12 hex characters.
	 */
	public static function version(): string {
		$rev = get_option( self::REV, '' );
		$rev = is_scalar( $rev ) ? (string) $rev : '';
		return substr( md5( AMATA_TN_VERSION . '|' . $rev . '|' . md5( (string) wp_json_encode( Links::for_frontend() ) ) ), 0, 12 );
	}

	/**
	 * @param int      $post_id
	 * @param \WP_Post $post
	 */
	public static function on_save_post( $post_id, $post ): void {
		if ( ! $post instanceof \WP_Post || wp_is_post_revision( $post_id ) || wp_is_post_autosave( $post_id ) ) {
			return;
		}
		// every type published_post_for() can resolve (url_to_postid() answers any viewable type), not post/page only
		if ( is_post_type_viewable( $post->post_type ) ) {
			self::flush(); // cheap: one delete; the map is rebuilt on the next print request
			Links::flush_star_cache(); // 0.8.9: a star article's title may have changed
			Links::flush_dead_cache(); // 0.8.9 (QA L4): a password set or cleared keeps the status, so no transition fires
		}
	}

	/** The browser's print settings: the route address and the back page's copy. */
	public static function localize(): void {
		if ( ! wp_script_is( Assets::HANDLE_JS, 'registered' ) ) {
			return;
		}
		wp_localize_script(
			Assets::HANDLE_JS,
			'AmataTemaNatalePrint',
			[
				'passagesUrl'     => esc_url_raw( rest_url( self::NS . self::ROUTE ) ),
				'passagesVersion' => self::version(),
				'offer'           => self::offer(),
			]
		);
	}

	/**
	 * THE ONE PLACE FOR THE BACK PAGE'S WORDS.
	 *
	 * copywriter's variant A (internal notes §1), word for word; owner shows Amata
	 * the page before launch (2026-12-09). The number and the address are only moved to their own line, as
	 * in design's design. Nothing printed by a reader says "bozza". To change the words without touching
	 * this file:
	 *   add_filter( 'amata_tn_print_offer', function ( $o ) { $o['heading'] = '…'; return $o; } );
	 * Every value is printed as TEXT (never HTML); the two urls must be http(s) (kept for a later web version:
	 * paper has no links). The QR code is NOT here: it is a fixed picture of the calculator url (print-qr.ts).
	 *
	 * @return array<string,string>
	 */
	public static function offer(): array {
		$words = [
			'kicker'        => 'Amata Gioviale',
			'heading'       => 'Il tuo tema non è una somma di pianeti',
			'intro'         => 'Un calcolatore ti dà le posizioni e i significati generali di ciascuna. In una consulenza guardo il tema nel suo insieme: come i pianeti dialogano, dove si rafforzano, dove si contraddicono. È lì che il tema comincia a somigliarti.',
			'consultTitle'  => 'Consulenza',
			'consultText'   => 'Scrivimi su WhatsApp per una consulenza personale:',
			'consultAction' => '+39 338 727 1537',
			'consultUrl'    => 'https://wa.me/393387271537',
			'coursesTitle'  => 'Corsi',
			'coursesText'   => "Se preferisci imparare a leggerlo da te, trovi i corsi dell'Accademia Astrea su",
			'coursesAction' => 'amatagioviale.it/accademia-corsi-astrologia',
			'coursesUrl'    => 'https://www.amatagioviale.it/accademia-corsi-astrologia/',
			'qrCaption'     => 'Rifai il calcolo, o calcola il tema di chi ami.',
		];
		$o = apply_filters( 'amata_tn_print_offer', $words );
		if ( ! is_array( $o ) ) {
			$o = $words;
		}
		$out = [];
		foreach ( $words as $k => $default ) {
			$v = isset( $o[ $k ] ) && is_scalar( $o[ $k ] ) ? (string) $o[ $k ] : '';
			if ( 'consultUrl' === $k || 'coursesUrl' === $k ) {
				$v = esc_url_raw( trim( $v ), [ 'http', 'https' ] );
			} else {
				$v = sanitize_text_field( $v );
			}
			$out[ $k ] = $v;
		}
		return $out;
	}

	/**
	 * The map, from the transient when the table has not changed.
	 *
	 * @return array{version:int,passages:array<string,array<string,mixed>>}
	 */
	public static function get_map(): array {
		$rules  = Links::for_frontend();
		$hash   = md5( (string) wp_json_encode( $rules ) );
		$cached = get_transient( self::CACHE );
		if ( is_array( $cached ) && isset( $cached['hash'], $cached['data'] ) && $cached['hash'] === $hash && is_array( $cached['data'] ) ) {
			return $cached['data'];
		}
		$started = time();
		$ids     = [];
		$data    = self::build( $rules, $ids );
		// A target saved WHILE this map was being built (a password set, a paragraph cut, a status change) may
		// be in it as it was: answer this request with it, but never store it for 12 hours. The save's own
		// flush ran before this check, so the next request rebuilds from the saved article.
		if ( ! self::targets_changed_since( $ids, $started ) ) {
			set_transient( self::CACHE, [ 'hash' => $hash, 'data' => $data ], self::CACHE_TTL );
		}
		return $data;
	}

	/**
	 * Did any of these posts change from $since on (or can we not tell)? Fails closed: a failed query = changed.
	 *
	 * @param int[] $ids
	 */
	private static function targets_changed_since( array $ids, int $since ): bool {
		$ids = array_values( array_unique( array_filter( array_map( 'intval', $ids ) ) ) );
		if ( ! $ids ) {
			return false;
		}
		global $wpdb;
		$marks = implode( ',', array_fill( 0, count( $ids ), '%d' ) );
		$n     = $wpdb->get_var(
			$wpdb->prepare(
				"SELECT COUNT(*) FROM {$wpdb->posts} WHERE ID IN ($marks) AND ( post_status <> 'publish' OR post_password <> '' OR post_modified_gmt >= %s )", // phpcs:ignore WordPress.DB.PreparedSQLPlaceholders
				array_merge( $ids, [ gmdate( 'Y-m-d H:i:s', $since - 1 ) ] )
			)
		);
		return null === $n || (int) $n > 0;
	}

	/**
	 * Built as a visitor would see it: the current user is set to nobody for the build, so a block that
	 * prints something only for a signed-in editor can never end up in the cached, public map.
	 *
	 * @param array<int,array<string,mixed>> $rules Links::for_frontend() rows
	 * @param int[]                          $ids   out: the post ids the map was read from
	 * @return array{version:int,passages:array<string,array<string,mixed>>}
	 */
	private static function build( array $rules, array &$ids = [] ): array {
		$user = get_current_user_id();
		wp_set_current_user( 0 );
		try {
			$by_base   = [];
			$labels    = [];
			$star_base = [];
			foreach ( $rules as $r ) {
				$u = isset( $r['u'] ) ? (string) $r['u'] : '';
				$hash_at = strpos( $u, '#' );
				if ( false === $hash_at ) {
					continue; // a whole-article link has no passage
				}
				$base   = substr( $u, 0, $hash_at );
				$anchor = substr( $u, $hash_at + 1 );
				if ( '' === $anchor || ! preg_match( '/\A[A-Za-z0-9_-]{1,120}\z/', $anchor ) ) {
					continue;
				}
				$by_base[ $base ][ $u ] = $anchor;
				if ( ! empty( $r['f'] ) && ! isset( $star_base[ (string) $r['f'] ] ) ) {
					$star_base[ (string) $r['f'] ] = $base; // 0.8.9: the star's article
				}
				// the source line names the article as the table does ("Venere nei segni"); the post title otherwise.
				// 0.8.9: a conjunction rule's label is the reading's heading, so its source is always the post title.
				if ( empty( $r['c'] ) && ! empty( $r['l'] ) && ! isset( $labels[ $u ] ) ) {
					$labels[ $u ] = self::plain( (string) $r['l'] );
				}
			}

			$passages = [];
			foreach ( $by_base as $base => $wanted ) {
				$post = self::published_post_for( $base );
				if ( ! $post ) {
					continue;
				}
				$ids[]    = (int) $post->ID;
				$sections = self::sections( self::render( $post ), array_values( array_unique( $wanted ) ) );
				$title    = self::plain( get_the_title( $post ) );
				$url      = esc_url_raw( (string) get_permalink( $post ) );
				foreach ( $wanted as $u => $anchor ) {
					if ( ! isset( $sections[ $anchor ] ) ) {
						continue; // the heading is gone from the article: no passage, no guess
					}
					$passages[ $u ] = [
						'title'  => $sections[ $anchor ]['title'],
						'html'   => $sections[ $anchor ]['html'],
						'source' => [
							'title' => '' !== ( $labels[ $u ] ?? '' ) ? $labels[ $u ] : $title,
							'url'   => $url,
						],
					];
				}
			}
			// 0.8.9: the star articles, in the calculator's order (Links::STARS)
			$stars = [];
			foreach ( array_keys( Links::STARS ) as $name ) {
				if ( ! isset( $star_base[ $name ] ) ) {
					continue;
				}
				$post = self::published_post_for( $star_base[ $name ] );
				if ( ! $post ) {
					continue;
				}
				$ids[]          = (int) $post->ID;
				$stars[ $name ] = [
					'url'     => esc_url_raw( (string) get_permalink( $post ) ),
					'title'   => self::plain( get_the_title( $post ) ),
					'excerpt' => self::star_excerpt( $post ),
				];
			}
			return [ 'version' => 1, 'passages' => $passages, 'stars' => $stars ];
		} finally {
			wp_set_current_user( $user );
		}
	}

	/**
	 * 0.8.9: a star article's short text: her Rank Math description as stored, else the post excerpt; plain text.
	 * A description holding a Rank Math variable (%title%, %sep%…) is not the words a reader sees, so it falls
	 * back to the excerpt rather than print the variable.
	 */
	private static function star_excerpt( \WP_Post $post ): string {
		$desc = get_post_meta( $post->ID, 'rank_math_description', true );
		$desc = is_string( $desc ) ? self::plain( $desc ) : '';
		if ( '' !== $desc && ! preg_match( '/%[a-z_]+(?:\([^)]*\))?%/i', $desc ) ) {
			return $desc;
		}
		return self::plain( (string) $post->post_excerpt );
	}

	/** 0.8.9: the same test, for Links::star_articles() (the star table's links on the calculator page). */
	public static function published_post( string $base ): ?\WP_Post {
		return self::published_post_for( $base );
	}

	/** The published, public, not password-protected post a base url names on THIS site; null otherwise. */
	private static function published_post_for( string $base ): ?\WP_Post {
		$url = trim( $base );
		if ( '' === $url ) {
			return null;
		}
		if ( '/' === $url[0] && ( ! isset( $url[1] ) || '/' !== $url[1] ) ) {
			$url = home_url( $url );
		}
		$post_id = url_to_postid( $url ); // published posts and pages on this site only
		if ( ! $post_id ) {
			// url_to_postid() can miss a published post (a plugin's rewrite rules, the other www-form of the
			// host): look the path up directly, on THIS site's host only.
			$host = strtolower( (string) wp_parse_url( $url, PHP_URL_HOST ) );
			$home = strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) );
			if ( '' === $host || preg_replace( '/^www\./', '', $host ) !== preg_replace( '/^www\./', '', $home ) ) {
				return null;
			}
			$path      = trim( (string) wp_parse_url( $url, PHP_URL_PATH ), '/' );
			$home_path = trim( (string) wp_parse_url( home_url(), PHP_URL_PATH ), '/' );
			if ( '' !== $home_path && 0 === strpos( $path, $home_path ) ) {
				$path = trim( substr( $path, strlen( $home_path ) ), '/' );
			}
			if ( '' === $path ) {
				return null;
			}
			$found   = get_page_by_path( $path, OBJECT, [ 'post', 'page' ] );
			$post_id = $found instanceof \WP_Post ? (int) $found->ID : 0;
			if ( ! $post_id ) {
				return null;
			}
		}
		$post = get_post( $post_id );
		if ( ! $post instanceof \WP_Post
			|| 'publish' !== $post->post_status
			|| '' !== (string) $post->post_password
			|| ! is_post_type_viewable( $post->post_type ) ) {
			return null;
		}
		return $post;
	}

	/** The article as HTML, with WordPress core formatting only. */
	private static function render( \WP_Post $post ): string {
		$c = (string) $post->post_content;
		$c = has_blocks( $c ) ? do_blocks( $c ) : wpautop( $c );
		$c = shortcode_unautop( $c );
		$c = strip_shortcodes( $c );
		return wptexturize( $c );
	}

	/**
	 * The wanted sections of one article.
	 *
	 * @param string[] $anchors
	 * @return array<string,array{title:string,html:string}>
	 */
	private static function sections( string $html, array $anchors ): array {
		if ( '' === trim( $html ) || ! class_exists( '\DOMDocument' ) ) {
			return [];
		}
		$doc  = new \DOMDocument();
		$prev = libxml_use_internal_errors( true );
		$doc->loadHTML( '<?xml encoding="utf-8"?><div id="amata-tn-passages-root">' . $html . '</div>', LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING );
		libxml_clear_errors();
		libxml_use_internal_errors( $prev );
		self::defuse( $doc );

		$out = [];
		foreach ( $anchors as $anchor ) {
			$heading = self::heading_by_id( $doc, $anchor );
			if ( ! $heading ) {
				continue;
			}
			$level = (int) substr( strtolower( $heading->nodeName ), 1 );
			$parts = [];
			$words = 0;
			for ( $n = $heading->nextSibling; null !== $n; $n = $n->nextSibling ) {
				if ( self::ends_section( $n, $level ) ) {
					break;
				}
				$piece = $doc->saveHTML( $n );
				if ( false === $piece ) {
					continue;
				}
				$parts[] = $piece;
				$words  += str_word_count( wp_strip_all_tags( $piece ), 0, 'àèéìíòóùúÀÈÉÌÒÙçÇ\'’' );
				if ( $words >= self::MAX_WORDS ) {
					break;
				}
			}
			// a lower heading inside the section (an h3 under an h2) stays, as a bold line of its own
			$joined = (string) preg_replace( '#<h[1-6]\b[^>]*>(.*?)</h[1-6]>#is', '<p><strong>$1</strong></p>', implode( '', $parts ) );
			$clean  = self::clean( $joined );
			if ( '' === $clean ) {
				continue;
			}
			$out[ $anchor ] = [
				'title' => self::plain( $heading->textContent ),
				'html'  => $clean,
			];
		}
		return $out;
	}

	/**
	 * Before anything is cut: elements whose TEXT must not survive either (wp_kses drops a tag but keeps the
	 * text inside it, so a script's code or a style sheet would print as words) are removed whole, and a link
	 * that is not a plain web address keeps its words but loses the link.
	 */
	private static function defuse( \DOMDocument $doc ): void {
		$xp   = new \DOMXPath( $doc );
		$kill = $xp->query( '//script|//style|//noscript|//template|//iframe|//object|//embed|//svg|//math|//form|//button|//select|//textarea|//figure|//audio|//video|//canvas' );
		if ( $kill ) {
			foreach ( iterator_to_array( $kill ) as $n ) {
				if ( $n->parentNode ) {
					$n->parentNode->removeChild( $n );
				}
			}
		}
		$links = $xp->query( '//a' );
		if ( $links ) {
			foreach ( iterator_to_array( $links ) as $a ) {
				$href = $a instanceof \DOMElement ? trim( $a->getAttribute( 'href' ) ) : '';
				if ( preg_match( '#\Ahttps?://#i', $href ) || preg_match( '#\A/(?![/\\\\])#', $href ) ) {
					continue; // a web address, or a path on this site
				}
				if ( ! $a->parentNode ) {
					continue;
				}
				while ( $a->firstChild ) {
					$a->parentNode->insertBefore( $a->firstChild, $a );
				}
				$a->parentNode->removeChild( $a );
			}
		}
	}

	/** The h1–h6 carrying this id (ids were checked to be [A-Za-z0-9_-] before they got here). */
	private static function heading_by_id( \DOMDocument $doc, string $id ): ?\DOMElement {
		$xp    = new \DOMXPath( $doc );
		$nodes = $xp->query( '//*[@id="' . $id . '"]' );
		if ( ! $nodes || 0 === $nodes->length ) {
			return null;
		}
		$el = $nodes->item( 0 );
		if ( $el instanceof \DOMElement && preg_match( '/\Ah[1-6]\z/i', $el->nodeName ) ) {
			return $el;
		}
		return null;
	}

	/** A heading of the same or a higher level — itself, or inside a wrapper block — closes the section. */
	private static function ends_section( \DOMNode $n, int $level ): bool {
		if ( ! $n instanceof \DOMElement ) {
			return false;
		}
		$tags = [];
		for ( $l = 1; $l <= $level; $l++ ) {
			$tags[] = 'h' . $l;
		}
		if ( in_array( strtolower( $n->nodeName ), $tags, true ) ) {
			return true;
		}
		foreach ( $tags as $t ) {
			if ( $n->getElementsByTagName( $t )->length > 0 ) {
				return true;
			}
		}
		return false;
	}

	/** The allow-list, empty paragraphs dropped, whitespace tidied. */
	private static function clean( string $html ): string {
		$html = wp_kses( $html, self::ALLOWED, [ 'http', 'https' ] );
		// a shortcode of a plugin that is not active prints as its own text: never on paper. Only shortcode-shaped
		// tokens go — a name with a hyphen or underscore, or a name with name=value attributes — never "[sic]".
		$html = preg_replace( '#\[/?[a-z][a-z0-9]*[-_][a-z0-9_-]*(?:\s[^\]]*)?\]|\[[a-z][a-z0-9_-]*\s[^\]]*=[^\]]*\]#i', '', (string) $html );
		$tidy = preg_replace( '#<p>(?:\s|&nbsp;|&\#160;|\x{00A0}|<br\s*/?>)*</p>#iu', '', (string) $html );
		$html = null === $tidy ? (string) $html : $tidy; // null only on invalid UTF-8: keep the text rather than lose it
		$html = preg_replace( "/[ \t]*\n[\s]*/", "\n", (string) $html );
		return trim( (string) $html );
	}

	/** Plain text: tags gone, entities decoded, spaces collapsed. */
	private static function plain( string $s ): string {
		$s = html_entity_decode( wp_strip_all_tags( $s ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		return trim( (string) preg_replace( '/\s+/u', ' ', $s ) );
	}
}
