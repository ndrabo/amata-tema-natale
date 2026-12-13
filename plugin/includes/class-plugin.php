<?php
namespace Amata\TemaNatale;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Plugin {

	private static ?Plugin $instance = null;

	public static function instance(): Plugin {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	private function __construct() {
		// 0.6.0 (#2688): a post changing status (an article published, a page drafted
		// or trashed) can change which Approfondimenti links are live.
		add_action( 'transition_post_status', [ self::class, 'on_status_change' ], 10, 2 );
		if ( did_action( 'elementor/loaded' ) ) {
			add_action( 'elementor/widgets/register', [ $this, 'register_widgets' ] );
			add_action( 'elementor/elements/categories_registered', [ $this, 'register_category' ] );
			Assets::init();
		}
		if ( is_admin() ) {
			Admin::init();
		}
		// 0.8.0: the couple calculator's newsletter route (registers nothing without the Brevo constants)
		Newsletter::init();
		// 0.8.5: the printable reading's passages route (public, read-only, the same answer for everyone)
		Passages::init();
		// 0.8.9 (task 3786): Amata's 168 asteroid + 462 fixed-star conjunction readings go into the link table
		// ONCE, additively, on the first request after the update (a bridge install runs no activation hook)
		add_action( 'init', [ self::class, 'seed' ], 20 );
	}

	public static function seed(): void {
		if ( ! Links::seed_settled() ) {
			Links::maybe_seed();
		}
	}

	public function register_category( $elements_manager ): void {
		$elements_manager->add_category(
			'amata',
			[
				'title' => esc_html__( 'Amata Gioviale', 'amata-tema-natale' ),
				'icon'  => 'fa fa-star',
			]
		);
	}

	public function register_widgets( $widgets_manager ): void {
		require_once AMATA_TN_DIR . 'includes/class-widget-birth-chart.php';
		require_once AMATA_TN_DIR . 'includes/class-widget-ascendant.php';
		require_once AMATA_TN_DIR . 'includes/class-widget-compatibility.php';
		$widgets_manager->register( new Widget_Birth_Chart() );
		$widgets_manager->register( new Widget_Ascendant() );
		$widgets_manager->register( new Widget_Compatibility() );
	}

	/**
	 * @param string $new_status
	 * @param string $old_status
	 */
	public static function on_status_change( $new_status, $old_status ): void {
		if ( $new_status !== $old_status ) {
			Links::flush_dead_cache();
			Links::flush_star_cache(); // 0.8.9: the star table's article links follow the same statuses
			Passages::flush();
		}
	}
}
