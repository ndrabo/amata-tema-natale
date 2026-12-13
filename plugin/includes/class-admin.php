<?php
/**
 * Impostazioni → Tema Natale — the Approfondimenti link table.
 *
 * Two ways in, because this table has two very different working modes:
 *   1. Add one link at a time with dropdowns — Pianeta / Segno / Casa / articolo.
 *      This is the everyday case: Amata publishes a new piece, picks where it applies.
 *   2. Paste the whole table as CSV. There are ~180 rules for a full planet set, and
 *      rendering 180 rows of three <select>s each would be ~11,000 <option> elements
 *      on one admin page. The CSV box is how the bulk table actually gets in and out.
 *
 * @package Amata\TemaNatale
 */

namespace Amata\TemaNatale;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Admin {

	private const SLUG  = 'amata-tema-natale';
	private const NONCE = 'amata_tn_links_save';
	private const CAP   = 'manage_options';

	public static function init(): void {
		add_action( 'admin_menu', [ self::class, 'menu' ] );
		add_action( 'admin_post_amata_tn_save_links', [ self::class, 'handle_save' ] );
	}

	public static function menu(): void {
		add_options_page(
			esc_html__( 'Tema Natale', 'amata-tema-natale' ),
			esc_html__( 'Tema Natale', 'amata-tema-natale' ),
			self::CAP,
			self::SLUG,
			[ self::class, 'render' ]
		);
	}

	private static function url( array $args = [] ): string {
		return add_query_arg(
			array_merge( [ 'page' => self::SLUG ], $args ),
			admin_url( 'options-general.php' )
		);
	}

	// ---------------------------------------------------------------- save

	public static function handle_save(): void {
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'Non hai i permessi per modificare queste impostazioni.', 'amata-tema-natale' ), '', [ 'response' => 403 ] );
		}
		check_admin_referer( self::NONCE );

		$action = isset( $_POST['amata_action'] ) ? sanitize_key( wp_unslash( $_POST['amata_action'] ) ) : '';
		$rules  = Links::get();
		$notice = '';

		switch ( $action ) {
			case 'add':
				$row = [
					'planet' => isset( $_POST['planet'] ) ? sanitize_key( wp_unslash( $_POST['planet'] ) ) : '',
					'sign'   => isset( $_POST['sign'] ) ? sanitize_key( wp_unslash( $_POST['sign'] ) ) : '',
					'house'  => isset( $_POST['house'] ) ? (int) $_POST['house'] : 0,
					'url'    => isset( $_POST['url'] ) ? wp_unslash( $_POST['url'] ) : '',
					'label'  => isset( $_POST['label'] ) ? wp_unslash( $_POST['label'] ) : '',
					// 0.8.9: a conjunction reading (asteroid or fixed star + target); Links::sanitize() validates
					'conjunction' => isset( $_POST['conjunction'] ) ? sanitize_key( wp_unslash( $_POST['conjunction'] ) ) : '',
					'star'        => isset( $_POST['star'] ) ? sanitize_text_field( wp_unslash( $_POST['star'] ) ) : '',
				];
				$clean = Links::sanitize( [ $row ] );
				if ( empty( $clean ) ) {
					// 0.8.9 (QA L2): say which part is wrong. The url test is the one Links::sanitize() applies; a row
					// with a good url was refused for its planet / star / conjunction combination.
					$notice = '' === esc_url_raw( trim( (string) $row['url'] ), [ 'http', 'https' ] ) ? 'invalid' : 'invalid-combo';
					break;
				}
				$rules[] = $clean[0];
				Links::save( $rules );
				$notice = 'added';
				break;

			case 'delete':
				$idx = isset( $_POST['index'] ) ? (int) $_POST['index'] : -1;
				if ( isset( $rules[ $idx ] ) ) {
					array_splice( $rules, $idx, 1 );
					Links::save( $rules );
					$notice = 'deleted';
				}
				break;

			case 'import':
				$csv     = isset( $_POST['csv'] ) ? wp_unslash( $_POST['csv'] ) : '';
				$parsed  = self::parse_csv( (string) $csv );
				$replace = ! empty( $_POST['replace'] );
				$merged  = $replace ? $parsed : array_merge( $rules, $parsed );
				Links::save( $merged );
				$notice = 'imported-' . count( Links::get() );
				break;

			case 'clear':
				Links::save( [] );
				$notice = 'cleared';
				break;
		}

		wp_safe_redirect( self::url( $notice ? [ 'amata_notice' => $notice ] : [] ) );
		exit;
	}

	/**
	 * CSV → rules. Header row optional; column order is planet,sign,house,url,label,post_id,conjunction,star
	 * (0.8.9 added the last two; a 5- or 6-column paste still reads as before, with no conjunction).
	 * Every row still goes through Links::sanitize(), so a malformed paste drops the
	 * bad rows rather than the whole import.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	private static function parse_csv( string $csv ): array {
		$rows = [];
		foreach ( preg_split( '/\r\n|\r|\n/', $csv ) as $line ) {
			$line = trim( $line );
			if ( '' === $line ) {
				continue;
			}
			$cols = str_getcsv( $line );
			if ( ! $cols || count( $cols ) < 4 ) {
				continue;
			}
			if ( 0 === strcasecmp( trim( (string) $cols[0] ), 'planet' ) ) {
				continue; // header
			}
			$rows[] = [
				'planet'  => $cols[0] ?? '',
				'sign'    => $cols[1] ?? '',
				'house'   => $cols[2] ?? 0,
				'url'     => $cols[3] ?? '',
				'label'   => $cols[4] ?? '',
				'post_id' => $cols[5] ?? 0,
				'conjunction' => $cols[6] ?? '',
				'star'        => $cols[7] ?? '',
			];
		}
		return Links::sanitize( $rows );
	}

	private static function to_csv( array $rules ): string {
		// 0.8.9: conjunction + star travel with the row, so "Salva tabella" (replace) keeps the conjunction readings
		$out = "planet,sign,house,url,label,post_id,conjunction,star\n";
		foreach ( $rules as $r ) {
			$out .= sprintf(
				"%s,%s,%s,%s,%s,%s,%s,%s\n",
				$r['planet'],
				$r['sign'],
				$r['house'] ?: '',
				$r['url'],
				str_replace( ',', ' ', (string) $r['label'] ),
				$r['post_id'] ?? 0,
				$r['conjunction'] ?? '',
				str_replace( ',', ' ', (string) ( $r['star'] ?? '' ) )
			);
		}
		return $out;
	}

	// -------------------------------------------------------------- render

	public static function render(): void {
		if ( ! current_user_can( self::CAP ) ) {
			return;
		}
		$rules  = Links::get();
		$notice = isset( $_GET['amata_notice'] ) ? sanitize_text_field( wp_unslash( $_GET['amata_notice'] ) ) : '';
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Tema Natale — Approfondimenti', 'amata-tema-natale' ); ?></h1>

			<?php if ( $notice ) : ?>
				<div class="notice notice-<?php echo in_array( $notice, [ 'invalid', 'invalid-combo' ], true ) ? 'error' : 'success'; ?> is-dismissible">
					<p><?php echo esc_html( self::notice_text( $notice ) ); ?></p>
				</div>
			<?php endif; ?>

			<p class="description" style="max-width:52em">
				<?php esc_html_e( 'Ogni regola collega una posizione del tema natale a un articolo. Lascia un campo su “qualsiasi” per renderlo più generale: una regola più specifica ha sempre la precedenza su una più generica.', 'amata-tema-natale' ); ?>
				<br>
				<?php esc_html_e( 'Segno e casa vengono risolti separatamente, quindi una riga come “Mercurio in Gemelli in Casa 4” mostra due link: l’articolo sui segni e quello sulle case.', 'amata-tema-natale' ); ?>
			</p>

			<h2><?php esc_html_e( 'Aggiungi un collegamento', 'amata-tema-natale' ); ?></h2>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<?php wp_nonce_field( self::NONCE ); ?>
				<input type="hidden" name="action" value="amata_tn_save_links">
				<input type="hidden" name="amata_action" value="add">
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="amata-planet"><?php esc_html_e( 'Pianeta', 'amata-tema-natale' ); ?></label></th>
						<td>
							<select name="planet" id="amata-planet">
								<option value="">— <?php esc_html_e( 'qualsiasi', 'amata-tema-natale' ); ?> —</option>
								<?php foreach ( Links::PLANETS as $k => $label ) : ?>
									<option value="<?php echo esc_attr( $k ); ?>"><?php echo esc_html( $label ); ?></option>
								<?php endforeach; ?>
								<optgroup label="<?php esc_attr_e( 'Asteroidi', 'amata-tema-natale' ); ?>">
									<?php foreach ( Links::ASTEROIDS as $k => $label ) : ?>
										<option value="<?php echo esc_attr( $k ); ?>"><?php echo esc_html( $label ); ?></option>
									<?php endforeach; ?>
								</optgroup>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="amata-star"><?php esc_html_e( 'Stella fissa', 'amata-tema-natale' ); ?></label></th>
						<td>
							<select name="star" id="amata-star">
								<option value="">— <?php esc_html_e( 'nessuna', 'amata-tema-natale' ); ?> —</option>
								<?php foreach ( Links::STARS as $k => $label ) : ?>
									<option value="<?php echo esc_attr( $k ); ?>"><?php echo esc_html( $label ); ?></option>
								<?php endforeach; ?>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="amata-conjunction"><?php esc_html_e( 'Congiunzione con', 'amata-tema-natale' ); ?></label></th>
						<td>
							<select name="conjunction" id="amata-conjunction">
								<option value="">— <?php esc_html_e( 'nessuna', 'amata-tema-natale' ); ?> —</option>
								<?php foreach ( Links::TARGETS as $k => $label ) : ?>
									<option value="<?php echo esc_attr( $k ); ?>"><?php echo esc_html( $label ); ?></option>
								<?php endforeach; ?>
							</select>
							<p class="description"><?php esc_html_e( 'Per una lettura di congiunzione: scegli un asteroide (in Pianeta) oppure una stella fissa, e il pianeta o il cardine con cui è in congiunzione. Segno e casa vengono ignorati. La scheda appare quando la congiunzione è entro circa un grado; senza l\'ora di nascita i cardini e la Luna restano esclusi.', 'amata-tema-natale' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="amata-sign"><?php esc_html_e( 'Segno', 'amata-tema-natale' ); ?></label></th>
						<td>
							<select name="sign" id="amata-sign">
								<option value="">— <?php esc_html_e( 'qualsiasi', 'amata-tema-natale' ); ?> —</option>
								<?php foreach ( Links::SIGNS as $k => $label ) : ?>
									<option value="<?php echo esc_attr( $k ); ?>"><?php echo esc_html( $label ); ?></option>
								<?php endforeach; ?>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="amata-house"><?php esc_html_e( 'Casa', 'amata-tema-natale' ); ?></label></th>
						<td>
							<select name="house" id="amata-house">
								<option value="0">— <?php esc_html_e( 'qualsiasi', 'amata-tema-natale' ); ?> —</option>
								<?php for ( $i = 1; $i <= 12; $i++ ) : ?>
									<option value="<?php echo esc_attr( (string) $i ); ?>"><?php echo esc_html( sprintf( /* translators: %d: house number */ __( 'Casa %d', 'amata-tema-natale' ), $i ) ); ?></option>
								<?php endfor; ?>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="amata-url"><?php esc_html_e( 'Link articolo', 'amata-tema-natale' ); ?></label></th>
						<td>
							<input type="url" name="url" id="amata-url" class="regular-text code" placeholder="https://www.amatagioviale.it/mercurio-nei-segni/#mercurio-in-gemelli" required>
							<p class="description"><?php esc_html_e( 'Puoi includere un’ancora (#) per portare il lettore direttamente al paragrafo giusto.', 'amata-tema-natale' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="amata-label"><?php esc_html_e( 'Etichetta', 'amata-tema-natale' ); ?></label></th>
						<td><input type="text" name="label" id="amata-label" class="regular-text" placeholder="<?php esc_attr_e( 'Mercurio nei segni', 'amata-tema-natale' ); ?>"></td>
					</tr>
				</table>
				<?php submit_button( __( 'Aggiungi collegamento', 'amata-tema-natale' ) ); ?>
			</form>

			<hr>

			<h2>
				<?php
				printf(
					/* translators: %d: number of rules */
					esc_html__( 'Tabella completa (%d regole)', 'amata-tema-natale' ),
					count( $rules )
				);
				?>
			</h2>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<?php wp_nonce_field( self::NONCE ); ?>
				<input type="hidden" name="action" value="amata_tn_save_links">
				<input type="hidden" name="amata_action" value="import">
				<p class="description"><?php esc_html_e( 'Colonne: planet, sign, house, url, label, post_id, conjunction, star. Le righe non valide vengono ignorate, il resto viene importato.', 'amata-tema-natale' ); ?></p>
				<textarea name="csv" rows="14" style="width:100%;font-family:monospace;font-size:12px"><?php echo esc_textarea( self::to_csv( $rules ) ); ?></textarea>
				<p>
					<label><input type="checkbox" name="replace" value="1" checked> <?php esc_html_e( 'Sostituisci tutte le regole esistenti', 'amata-tema-natale' ); ?></label>
				</p>
				<?php submit_button( __( 'Salva tabella', 'amata-tema-natale' ) ); ?>
			</form>

			<?php if ( $rules ) : ?>
				<h2><?php esc_html_e( 'Regole attive', 'amata-tema-natale' ); ?></h2>
				<table class="widefat striped">
					<thead>
						<tr>
							<th><?php esc_html_e( 'Pianeta', 'amata-tema-natale' ); ?></th>
							<th><?php esc_html_e( 'Segno', 'amata-tema-natale' ); ?></th>
							<th><?php esc_html_e( 'Casa', 'amata-tema-natale' ); ?></th>
							<th><?php esc_html_e( 'Congiunzione con', 'amata-tema-natale' ); ?></th>
							<th><?php esc_html_e( 'Articolo', 'amata-tema-natale' ); ?></th>
							<th></th>
						</tr>
					</thead>
					<tbody>
					<?php foreach ( $rules as $i => $r ) : ?>
						<tr>
							<td><?php echo esc_html( self::who( $r ) ); ?></td>
							<td><?php echo esc_html( $r['sign'] ? ( Links::SIGNS[ $r['sign'] ] ?? $r['sign'] ) : '—' ); ?></td>
							<td><?php echo esc_html( $r['house'] ? (string) $r['house'] : '—' ); ?></td>
							<td><?php echo esc_html( ! empty( $r['conjunction'] ) ? ( Links::TARGETS[ $r['conjunction'] ] ?? $r['conjunction'] ) : '—' ); ?></td>
							<td>
								<a href="<?php echo esc_url( $r['url'] ); ?>" target="_blank" rel="noopener"><?php echo esc_html( $r['label'] ? $r['label'] : $r['url'] ); ?></a>
								<code style="font-size:11px;opacity:.6"><?php echo esc_html( (string) wp_parse_url( $r['url'], PHP_URL_FRAGMENT ) ); ?></code>
							</td>
							<td>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0">
									<?php wp_nonce_field( self::NONCE ); ?>
									<input type="hidden" name="action" value="amata_tn_save_links">
									<input type="hidden" name="amata_action" value="delete">
									<input type="hidden" name="index" value="<?php echo esc_attr( (string) $i ); ?>">
									<button type="submit" class="button-link delete"><?php esc_html_e( 'Elimina', 'amata-tema-natale' ); ?></button>
								</form>
							</td>
						</tr>
					<?php endforeach; ?>
					</tbody>
				</table>
			<?php endif; ?>
		</div>
		<?php
	}

	/** 0.8.9: the "Pianeta" cell: a planet, an asteroid or a fixed star. */
	private static function who( array $r ): string {
		if ( ! empty( $r['star'] ) ) {
			return Links::STARS[ $r['star'] ] ?? (string) $r['star'];
		}
		if ( ! empty( $r['planet'] ) ) {
			return Links::PLANETS[ $r['planet'] ] ?? Links::ASTEROIDS[ $r['planet'] ] ?? (string) $r['planet'];
		}
		return '—';
	}

	private static function notice_text( string $notice ): string {
		if ( 0 === strpos( $notice, 'imported-' ) ) {
			return sprintf(
				/* translators: %d: number of rules */
				__( 'Tabella salvata: %d regole attive.', 'amata-tema-natale' ),
				(int) substr( $notice, 9 )
			);
		}
		switch ( $notice ) {
			case 'added':
				return __( 'Collegamento aggiunto.', 'amata-tema-natale' );
			case 'deleted':
				return __( 'Collegamento eliminato.', 'amata-tema-natale' );
			case 'cleared':
				return __( 'Tutte le regole sono state rimosse.', 'amata-tema-natale' );
			case 'invalid':
				return __( 'Collegamento non valido: controlla l’URL (sono ammessi solo http e https).', 'amata-tema-natale' );
			case 'invalid-combo':
				return __( 'Combinazione non valida: controlla Pianeta, Stella fissa e Congiunzione con. Un asteroide o una stella fissa vanno sempre con una congiunzione, gli altri pianeti mai.', 'amata-tema-natale' );
		}
		return __( 'Impostazioni salvate.', 'amata-tema-natale' );
	}
}
