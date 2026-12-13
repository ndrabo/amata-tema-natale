<?php
/**
 * Plugin Name:       Amata Tema Natale
 * Plugin URI:        https://www.amatagioviale.it/
 * Description:       Calcolatore di tema natale interattivo. Calcoli astrologici di precisione (Swiss Ephemeris) eseguiti interamente nel browser del visitatore — nessun dato di nascita viene mai trasmesso o memorizzato sul server.
 * Version:           0.8.9
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Requires Plugins:  elementor
 * Author:            AmataGioviale
 * License:           AGPL-3.0-or-later
 * License URI:       https://www.gnu.org/licenses/agpl-3.0.html
 * Text Domain:       amata-tema-natale
 * Domain Path:       /languages
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'AMATA_TN_VERSION', '0.8.9' );
define( 'AMATA_TN_FILE', __FILE__ );
define( 'AMATA_TN_DIR', plugin_dir_path( __FILE__ ) );
define( 'AMATA_TN_URL', plugin_dir_url( __FILE__ ) );
define( 'AMATA_TN_MIN_ELEMENTOR', '3.0.0' );
define( 'AMATA_TN_MIN_PHP', '7.4' );

require_once AMATA_TN_DIR . 'includes/class-links.php';
require_once AMATA_TN_DIR . 'includes/class-admin.php';
require_once AMATA_TN_DIR . 'includes/class-assets.php';
require_once AMATA_TN_DIR . 'includes/class-newsletter.php';
require_once AMATA_TN_DIR . 'includes/class-passages.php';
require_once AMATA_TN_DIR . 'includes/class-plugin.php';

add_action( 'plugins_loaded', static function () {
	if ( version_compare( PHP_VERSION, AMATA_TN_MIN_PHP, '<' ) ) {
		return;
	}

	if ( ! did_action( 'elementor/loaded' ) ) {
		add_action( 'admin_notices', static function () {
			$msg = sprintf(
				/* translators: %s: Elementor plugin name */
				esc_html__( 'Amata Tema Natale richiede %s attivo per mostrare il calcolatore. Le impostazioni degli approfondimenti restano modificabili.', 'amata-tema-natale' ),
				'<strong>Elementor</strong>'
			);
			printf( '<div class="notice notice-warning is-dismissible"><p>%s</p></div>', $msg ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		} );
	}

	// Boot either way. Without Elementor the widget simply never registers, but the
	// Approfondimenti table stays readable and editable — losing the settings screen
	// because a DIFFERENT plugin is inactive would strand the data.
	\Amata\TemaNatale\Plugin::instance();
} );
