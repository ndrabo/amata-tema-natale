<?php
namespace Amata\TemaNatale;

use Elementor\Controls_Manager;
use Elementor\Widget_Base;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * 0.8.0: "Compatibilità di coppia" — two birth charts compared in the visitor's browser.
 *
 * Same engine, ephemeris, city list and fonts as the birth-chart and ascendant widgets (the
 * same files at the same addresses). The page carries no birth data: the widget prints an
 * empty mount point with its config; everything is computed by assets/dist/compat.js.
 *
 * The texts live in assets/compat/testi.json, the doctrine rules in assets/compat/regole.json.
 * Replacing either file (same keys) changes the page with no code change; the file's mtime is
 * the cache-buster in its address.
 */
class Widget_Compatibility extends Widget_Base {

	public function get_name(): string {
		return 'amata_compatibility';
	}

	public function get_title(): string {
		return esc_html__( 'Compatibilità di coppia', 'amata-tema-natale' );
	}

	public function get_icon(): string {
		return 'eicon-heart-o';
	}

	public function get_categories(): array {
		return [ 'amata' ];
	}

	public function get_keywords(): array {
		return [ 'astrologia', 'compatibilità', 'coppia', 'sinastria', 'segni' ];
	}

	public function get_script_depends(): array {
		return [ Assets::HANDLE_COMPAT ];
	}

	public function get_style_depends(): array {
		return [ Assets::HANDLE_COMPAT ];
	}

	protected function register_controls(): void {

		$this->start_controls_section(
			'section_links',
			[ 'label' => esc_html__( 'Collegamenti', 'amata-tema-natale' ) ]
		);

		$this->add_control(
			'consult_text',
			[
				'label'   => esc_html__( 'Testo del bottone consulto', 'amata-tema-natale' ),
				'type'    => Controls_Manager::TEXT,
				'default' => 'Prenota un consulto con Amata', // 0.8.2: owner, decision 48
			]
		);

		$this->add_control(
			'consult_url',
			[
				'label'   => esc_html__( 'Pagina del consulto', 'amata-tema-natale' ),
				'type'    => Controls_Manager::URL,
				'default' => [
					'url'         => 'https://www.amatagioviale.it/consulti-astrologici/',
					'is_external' => false,
					'nofollow'    => false,
				],
			]
		);

		$this->add_control(
			'share_url',
			[
				'label'       => esc_html__( 'Indirizzo nel testo condiviso', 'amata-tema-natale' ),
				'type'        => Controls_Manager::URL,
				'default'     => [ 'url' => 'https://www.amatagioviale.it/compatibilita-di-coppia/' ],
				'description' => esc_html__( 'L’indirizzo pubblico di questa pagina: così un risultato condiviso dall’anteprima non porta mai ?page_id=.', 'amata-tema-natale' ),
			]
		);

		$this->add_control(
			'sinastria_url',
			[
				'label'       => esc_html__( 'Articolo “Sinastria di coppia”', 'amata-tema-natale' ),
				'type'        => Controls_Manager::URL,
				'default'     => [ 'url' => '' ],
				'description' => esc_html__( 'Lascia vuoto finché l’articolo non è pubblicato: il collegamento compare solo quando qui c’è un indirizzo.', 'amata-tema-natale' ),
			]
		);

		$this->add_control(
			'source_url',
			[
				'label'       => esc_html__( 'Codice sorgente (AGPL)', 'amata-tema-natale' ),
				'type'        => Controls_Manager::URL,
				'default'     => [ 'url' => '' ],
				'description' => esc_html__( 'Lascia vuoto: si compila solo se si sceglie di pubblicare il codice sotto licenza AGPL.', 'amata-tema-natale' ),
			]
		);

		$this->end_controls_section();

		$this->start_controls_section(
			'section_newsletter',
			[ 'label' => esc_html__( 'Newsletter', 'amata-tema-natale' ) ]
		);

		$this->add_control(
			'newsletter_enabled',
			[
				'label'        => esc_html__( 'Mostra il box di iscrizione alla newsletter', 'amata-tema-natale' ),
				'type'         => Controls_Manager::SWITCHER,
				'default'      => '',
				'label_on'     => esc_html__( 'Sì', 'amata-tema-natale' ),
				'label_off'    => esc_html__( 'No', 'amata-tema-natale' ),
				'description'  => Newsletter::configured()
					? esc_html__( 'La chiave Brevo è configurata sul server.', 'amata-tema-natale' )
					: esc_html__( 'Nessuna chiave Brevo sul server: il box resta nascosto anche se lo accendi.', 'amata-tema-natale' ),
			]
		);

		$this->end_controls_section();
	}

	/**
	 * 0.8.1 (security review LOW-1): a text control is DECODED FIRST, THEN sanitised, so entity-encoded markup
	 * (`&lt;img …&gt;`) can never come back out as live markup. 0.8.0 sanitised first and decoded the whole
	 * config last, which undid the sanitising. The JSON_HEX_* flags at output stay as before.
	 * @param mixed $raw
	 */
	private static function text_of( $raw ): string {
		if ( ! is_string( $raw ) ) {
			return '';
		}
		return sanitize_text_field( html_entity_decode( $raw, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
	}

	/**
	 * 0.8.1 (LOW-1): esc_url_raw (no entity encoding, so nothing to decode afterwards), http/https only.
	 * @param mixed $control
	 */
	private static function url_of( $control ): string {
		$url = is_array( $control ) && is_string( $control['url'] ?? null ) ? trim( $control['url'] ) : '';
		if ( '' === $url ) {
			return '';
		}
		return (string) esc_url_raw( $url, [ 'http', 'https' ] );
	}

	/** A plugin data file's public address, with its mtime as the version (so a file swap is never stale). */
	public static function data_url( string $file ): string {
		$path = AMATA_TN_DIR . 'assets/compat/' . $file;
		$ver  = is_readable( $path ) ? (string) filemtime( $path ) : AMATA_TN_VERSION;
		return add_query_arg( 'ver', rawurlencode( $ver ), AMATA_TN_URL . 'assets/compat/' . $file );
	}

	protected function render(): void {
		$s = $this->get_settings_for_display();

		$newsletter = null;
		if ( 'yes' === ( $s['newsletter_enabled'] ?? '' ) && Newsletter::configured() ) {
			$newsletter = [ 'endpoint' => esc_url_raw( rest_url( Newsletter::NS . Newsletter::ROUTE ) ) ];
		}

		$privacy = function_exists( 'get_privacy_policy_url' ) ? (string) get_privacy_policy_url() : '';

		$config = [
			'textsUrl'     => esc_url_raw( self::data_url( 'testi.json' ) ),
			'rulesUrl'     => esc_url_raw( self::data_url( 'regole.json' ) ),
			'consultText'  => self::text_of( $s['consult_text'] ?? '' ),
			'consultUrl'   => self::url_of( $s['consult_url'] ?? null ),
			'shareUrl'     => self::url_of( $s['share_url'] ?? null ),
			'sinastriaUrl' => self::url_of( $s['sinastria_url'] ?? null ),
			'sourceUrl'    => self::url_of( $s['source_url'] ?? null ),
			'privacyUrl'   => '' !== $privacy ? (string) esc_url_raw( $privacy, [ 'http', 'https' ] ) : '',
			'newsletter'   => $newsletter,
		];

		$json = wp_json_encode( $config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
		?>
		<div
			class="amata-tn amata-cc"
			id="<?php echo esc_attr( 'amata-cc-' . $this->get_id() ); ?>"
			data-amata-compatibility
			data-config="<?php echo esc_attr( (string) $json ); ?>"
		>
			<noscript>
				<?php esc_html_e( 'Per utilizzare il calcolatore di compatibilità è necessario abilitare JavaScript.', 'amata-tema-natale' ); ?>
			</noscript>
		</div>
		<?php
	}
}
