<?php
/**
 * Amata Tema Natale — uninstall (0.8.2).
 *
 * Removes only what the couple calculator's newsletter route can leave behind: the wp-admin alarm option and its
 * rate-limit transients (they also expire by themselves within a day). Nothing else is touched: the
 * Approfondimenti link table and every other setting stay as they have always been (unchanged since 0.4).
 */
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

delete_option( 'amata_tn_nl_alarm' );
delete_option( 'amata_tn_passages_rev' ); // 0.8.7: the passages version counter (Passages::version())

global $wpdb;
// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- one prepared delete of this plugin's own transients at uninstall
$wpdb->query(
	$wpdb->prepare(
		"DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s",
		$wpdb->esc_like( '_transient_amata_tn_nl_' ) . '%',
		$wpdb->esc_like( '_transient_timeout_amata_tn_nl_' ) . '%'
	)
);
