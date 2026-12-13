<?php
namespace Amata\TemaNatale;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Assets {

	public const HANDLE_JS  = 'amata-tema-natale';
	public const HANDLE_CSS = 'amata-tema-natale';
	/** 0.8.0: the couple calculator (script AND style share the handle, like the main bundle) */
	public const HANDLE_COMPAT = 'amata-tema-natale-compat';

	public static function init(): void {
		add_action( 'wp_enqueue_scripts', [ self::class, 'register' ] );
		add_filter( 'script_loader_tag', [ self::class, 'as_module' ], 10, 3 );
		// 0.8.1 (QA F4, security review LOW-2): no WordPress emoji script on a page carrying the couple
		// calculator. Only that page: every other page of the site keeps WordPress's default.
		add_action( 'wp', [ self::class, 'strip_emoji_on_compat_pages' ] );
	}

	/** True on a single page/post whose Elementor data holds the couple calculator widget. */
	public static function page_has_compat(): bool {
		if ( ! is_singular() ) {
			return false;
		}
		$id = (int) get_queried_object_id();
		if ( $id <= 0 ) {
			return false;
		}
		$data = get_post_meta( $id, '_elementor_data', true );
		return is_string( $data ) && false !== strpos( $data, '"widgetType":"amata_compatibility"' );
	}

	/**
	 * WordPress's emoji script swaps any emoji (one typed in a name, one in a text) for an image fetched from
	 * s.w.org, telling WordPress.org what the visitor typed or which reading they got. On this page it is not
	 * printed, nor its styles, nor its s.w.org DNS hint. U+FE0E on every glyph stays as the second belt.
	 * The filter lets a test rig keep the script on to prove that belt; production never sets it.
	 */
	public static function strip_emoji_on_compat_pages(): void {
		if ( ! apply_filters( 'amata_tn_compat_strip_emoji', true ) || ! self::page_has_compat() ) {
			return;
		}
		remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
		remove_action( 'wp_print_styles', 'print_emoji_styles' );
		remove_action( 'wp_enqueue_scripts', 'wp_enqueue_emoji_styles' );
		add_filter( 'emoji_svg_url', '__return_false' );
	}

	public static function register(): void {
		$dist = AMATA_TN_URL . 'assets/dist/';
		$ver  = AMATA_TN_VERSION;

		wp_register_script(
			self::HANDLE_JS,
			$dist . 'birth-chart.js',
			[],
			$ver,
			true
		);

		wp_register_style(
			self::HANDLE_CSS,
			$dist . 'birth-chart.css',
			[],
			$ver
		);

		// 0.8.0: the couple calculator. Its own bundle beside birth-chart.js, so the two existing
		// calculators' files are untouched; it shares their assets/ files and ../wasm/ (same URLs).
		wp_register_script( self::HANDLE_COMPAT, $dist . 'compat.js', [], $ver, true );
		wp_register_style( self::HANDLE_COMPAT, $dist . 'compat.css', [], $ver );

		wp_localize_script(
			self::HANDLE_JS,
			'AmataTemaNatale',
			[
				'assetBase' => $dist,
				'locale'    => str_replace( '_', '-', get_locale() ),
				// Only printed when the script is actually enqueued, i.e. on pages
				// carrying the widget - the table is ~180 rows.
				'links'     => Links::for_frontend(),
				// 0.8.9 (task 3786): each fixed star with a live article -> { u, t }, for the star table's links
				'stars'     => (object) Links::star_articles(),
			]
		);
	}

	public static function enqueue(): void {
		wp_enqueue_script( self::HANDLE_JS );
		wp_enqueue_style( self::HANDLE_CSS );
	}

	/** Convert our script tag to type="module" so import.meta.url resolves. */
	public static function as_module( string $tag, string $handle, string $src ): string {
		if ( $handle !== self::HANDLE_JS && $handle !== self::HANDLE_COMPAT ) {
			return $tag;
		}
		return sprintf(
			'<script type="module" src="%s" id="%s-js"></script>' . "\n",
			esc_url( $src ),
			esc_attr( $handle )
		);
	}
}
