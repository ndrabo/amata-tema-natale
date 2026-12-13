<?php
/**
 * Calcolo Ascendente — the ascendant-only mode of the Tema Natale calculator (0.6.0).
 *
 * Same engine, place search, time-zone and clock-change handling as the full natal
 * chart (one JavaScript bundle, one stylesheet). The result: the Ascendant's sign and
 * degree with its ruling planet(s) in sign and house, then the Moon, then the zodiac
 * sign (the Sun), then — smaller — the Descendant, each linked to Amata's reading; a
 * share card; the next steps. Without a birth time: only the Moon and the sign.
 *
 * Everything a visitor reads around the result is a setting here, so the page stays
 * editable in Elementor without touching code: the form's texts, the reading pages
 * (one url pattern per body, {segno} anywhere in it), the share text, the next steps.
 *
 * Nothing is computed or stored on the server: the birth data never leaves the
 * visitor's browser.
 *
 * @package Amata\TemaNatale
 */

namespace Amata\TemaNatale;

use Elementor\Controls_Manager;
use Elementor\Widget_Base;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Widget_Ascendant extends Widget_Base {

	/** Sign keys (the frontend's SignKey) => the slug in Amata's urls, anchors and file names. */
	private const SIGN_SLUGS = [
		'aries'       => 'ariete',
		'taurus'      => 'toro',
		'gemini'      => 'gemelli',
		'cancer'      => 'cancro',
		'leo'         => 'leone',
		'virgo'       => 'vergine',
		'libra'       => 'bilancia',
		'scorpio'     => 'scorpione',
		'sagittarius' => 'sagittario',
		'capricorn'   => 'capricorno',
		'aquarius'    => 'acquario',
		'pisces'      => 'pesci',
	];

	/** Amata's copy, Part B (version A — the "fascia oraria" option is not approved). */
	/** Amata's copy, Part B: the line under the Descendant. */
	private const DSC_NOTE = "È il punto opposto all'Ascendente, dove comincia la settima casa: racconta come incontri l'altro e che cosa vai a cercare in lui.";

	private const UNKNOWN_TIME_TEXT = "Senza l'ora non si può calcolare l'Ascendente: in un solo giorno sorgono tutti e dodici i segni. Cerca l'orario sulla copia integrale dell'atto di nascita, oppure calcola l'Ascendente all'inizio e alla fine della fascia in cui pensi di essere nato.";

	public function get_name(): string {
		return 'amata_ascendant';
	}

	public function get_title(): string {
		return esc_html__( 'Calcolo Ascendente', 'amata-tema-natale' );
	}

	public function get_icon(): string {
		return 'eicon-arrow-up';
	}

	public function get_categories(): array {
		return [ 'amata' ];
	}

	public function get_keywords(): array {
		return [ 'astrologia', 'ascendente', 'calcolo ascendente', 'luna', 'segno zodiacale', 'tema natale' ];
	}

	public function get_script_depends(): array {
		return [ Assets::HANDLE_JS ];
	}

	public function get_style_depends(): array {
		return [ Assets::HANDLE_CSS ];
	}

	protected function register_controls(): void {

		// ------------------------------------------------------------ result
		$this->start_controls_section(
			'section_result',
			[ 'label' => esc_html__( 'Risultato', 'amata-tema-natale' ) ]
		);

		$this->add_control(
			'show_sun_moon',
			[
				'label'       => esc_html__( 'Mostra anche Luna e Segno zodiacale (Sole)', 'amata-tema-natale' ),
				'type'        => Controls_Manager::SWITCHER,
				'default'     => 'yes',
				'label_on'    => esc_html__( 'Sì', 'amata-tema-natale' ),
				'label_off'   => esc_html__( 'No', 'amata-tema-natale' ),
				'description' => esc_html__( 'Spento: solo l’Ascendente.', 'amata-tema-natale' ),
			]
		);

		$this->add_control(
			'result_heading',
			[
				'label'       => esc_html__( 'Titolo del risultato', 'amata-tema-natale' ),
				'type'        => Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => esc_html__( 'Vuoto = “Il tuo Ascendente”', 'amata-tema-natale' ),
			]
		);

		$this->end_controls_section();

		// ------------------------------------------------------------ form texts
		$this->start_controls_section(
			'section_form',
			[ 'label' => esc_html__( 'Testi del modulo', 'amata-tema-natale' ) ]
		);

		foreach ( self::form_texts() as $key => $f ) {
			$this->add_control(
				$key,
				[
					'label'   => $f['label'],
					'type'    => $f['textarea'] ? Controls_Manager::TEXTAREA : Controls_Manager::TEXT,
					'default' => $f['default'],
				] + ( $f['textarea'] ? [ 'rows' => 4 ] : [] ) + ( isset( $f['description'] ) ? [ 'description' => $f['description'] ] : [] )
			);
		}

		$this->end_controls_section();

		// ------------------------------------------------------------ readings
		$this->start_controls_section(
			'section_readings',
			[ 'label' => esc_html__( 'Letture collegate', 'amata-tema-natale' ) ]
		);

		$this->add_control(
			'readings_notice',
			[
				'type'            => Controls_Manager::RAW_HTML,
				'raw'             => esc_html__( 'Indirizzo della lettura per ogni segno: {segno} diventa ariete, toro, gemelli, … e può stare nel percorso (una pagina per segno) o nell’ancora (#…). Un segno la cui pagina non è pubblicata non mostra il link. Campo vuoto = tabella Approfondimenti (Impostazioni → Tema Natale), come nel tema natale completo.', 'amata-tema-natale' ),
				'content_classes' => 'elementor-descriptor',
			]
		);

		foreach ( self::reading_bodies() as $key => $r ) {
			$this->add_control(
				"{$key}_url",
				[
					'label'       => $r['label'],
					'type'        => Controls_Manager::TEXT,
					'default'     => $r['default'],
					'placeholder' => $r['default'],
					'label_block' => true,
					'condition'   => in_array( $key, [ 'asc', 'dsc' ], true ) ? [] : [ 'show_sun_moon' => 'yes' ],
				]
			);
		}

		$this->add_control(
			'dsc_note',
			[
				'label'   => esc_html__( 'Discendente: riga di spiegazione', 'amata-tema-natale' ),
				'type'    => Controls_Manager::TEXTAREA,
				'rows'    => 3,
				'default' => self::DSC_NOTE,
			]
		);

		$this->add_control(
			'dsc_link_text',
			[
				'label'   => esc_html__( 'Discendente: testo del link', 'amata-tema-natale' ),
				'type'    => Controls_Manager::TEXT,
				'default' => 'La settima casa e il Discendente',
			]
		);

		$this->end_controls_section();

		// ------------------------------------------------------------ share
		$this->start_controls_section(
			'section_share',
			[ 'label' => esc_html__( 'Condividi', 'amata-tema-natale' ) ]
		);

		$this->add_control(
			'share_enabled',
			[
				'label'       => esc_html__( 'Mostra “Condividi il tuo Ascendente”', 'amata-tema-natale' ),
				'type'        => Controls_Manager::SWITCHER,
				'default'     => 'yes',
				'label_on'    => esc_html__( 'Sì', 'amata-tema-natale' ),
				'label_off'   => esc_html__( 'No', 'amata-tema-natale' ),
				'description' => esc_html__( 'Sul telefono apre la condivisione del sistema (storie Instagram, WhatsApp) con l’immagine del segno; sul computer offre l’immagine da scaricare e il link da copiare. Un’immagine fissa per segno, senza dati di nascita.', 'amata-tema-natale' ),
			]
		);

		$this->add_control(
			'share_text',
			[
				'label'       => esc_html__( 'Testo condiviso', 'amata-tema-natale' ),
				'type'        => Controls_Manager::TEXT,
				'default'     => 'Il mio Ascendente è in {segno}. Scopri il tuo:',
				'description' => esc_html__( '{segno} diventa il nome del segno; l’indirizzo viene aggiunto in fondo.', 'amata-tema-natale' ),
				'label_block' => true,
				'condition'   => [ 'share_enabled' => 'yes' ],
			]
		);

		$this->add_control(
			'share_url',
			[
				'label'       => esc_html__( 'Indirizzo condiviso', 'amata-tema-natale' ),
				'type'        => Controls_Manager::URL,
				'options'     => false,
				'default'     => [ 'url' => '' ],
				'placeholder' => esc_html__( 'Vuoto = questa pagina', 'amata-tema-natale' ),
				'condition'   => [ 'share_enabled' => 'yes' ],
			]
		);

		$this->end_controls_section();

		// ------------------------------------------------------------ next steps
		$this->start_controls_section(
			'section_next',
			[ 'label' => esc_html__( 'Passi successivi', 'amata-tema-natale' ) ]
		);

		$this->add_control(
			'next_heading',
			[
				'label'   => esc_html__( 'Titolo (facoltativo)', 'amata-tema-natale' ),
				'type'    => Controls_Manager::TEXT,
				'default' => '',
			]
		);

		$this->add_control(
			'next_text',
			[
				'label'   => esc_html__( 'Testo (facoltativo)', 'amata-tema-natale' ),
				'type'    => Controls_Manager::TEXTAREA,
				'rows'    => 3,
				'default' => '',
			]
		);

		foreach ( self::next_slots() as $key => $slot ) {
			$this->add_control(
				"next_{$key}_text",
				[
					'label'       => $slot['label'],
					'type'        => Controls_Manager::TEXT,
					'default'     => $slot['text'],
					'separator'   => 'before',
					'label_block' => true,
				] + ( isset( $slot['description'] ) ? [ 'description' => $slot['description'] ] : [] )
			);
			$this->add_control(
				"next_{$key}_url",
				[
					'label'   => esc_html__( 'Link', 'amata-tema-natale' ),
					'type'    => Controls_Manager::URL,
					'options' => false,
					'default' => [ 'url' => $slot['url'] ],
				]
			);
		}

		$this->end_controls_section();
	}

	/** @return array<string,array<string,mixed>> */
	private static function form_texts(): array {
		return [
			'form_title'             => [ 'label' => esc_html__( 'Titolo del modulo', 'amata-tema-natale' ), 'default' => 'Calcola il tuo Ascendente', 'textarea' => false ],
			'time_hint'              => [ 'label' => esc_html__( 'Aiuto sotto l’ora', 'amata-tema-natale' ), 'default' => "Scrivi l'ora riportata sull'atto di nascita: al fuso e all'ora legale pensa il calcolatore.", 'textarea' => false ],
			'place_hint'             => [ 'label' => esc_html__( 'Aiuto sotto il luogo', 'amata-tema-natale' ), 'default' => "Scegli la città dall'elenco: la longitudine conta quanto l'ora.", 'textarea' => false ],
			'unknown_time_text'      => [ 'label' => esc_html__( 'Testo se l’ora non è nota', 'amata-tema-natale' ), 'default' => self::UNKNOWN_TIME_TEXT, 'textarea' => true, 'description' => esc_html__( 'Compare quando il visitatore spunta “Non conosco l’ora di nascita”: senza l’ora nessun risultato viene calcolato.', 'amata-tema-natale' ) ],
			'unknown_time_link_text' => [ 'label' => esc_html__( 'Link sotto quel testo', 'amata-tema-natale' ), 'default' => 'Come trovare la tua ora di nascita', 'textarea' => false ],
			'unknown_time_link'      => [ 'label' => esc_html__( 'Destinazione del link', 'amata-tema-natale' ), 'default' => '#ora-di-nascita', 'textarea' => false, 'description' => esc_html__( 'Un’ancora della pagina (#ora-di-nascita) o un indirizzo.', 'amata-tema-natale' ) ],
			'submit_text'            => [ 'label' => esc_html__( 'Pulsante', 'amata-tema-natale' ), 'default' => "Calcola l'Ascendente", 'textarea' => false ],
		];
	}

	/** @return array<string,array<string,string>> */
	private static function reading_bodies(): array {
		return [
			'asc'  => [
				'label'   => esc_html__( 'Ascendente: indirizzo della lettura', 'amata-tema-natale' ),
				'default' => home_url( '/ascendente-{segno}/' ),
			],
			'moon' => [
				'label'   => esc_html__( 'Luna: indirizzo della lettura', 'amata-tema-natale' ),
				'default' => home_url( '/luna-nei-segni/#luna-in-{segno}' ),
			],
			'sun'  => [
				'label'   => esc_html__( 'Segno zodiacale (Sole): indirizzo della lettura', 'amata-tema-natale' ),
				'default' => home_url( '/sole-nei-segni/#sole-in-{segno}' ),
			],
			'dsc'  => [
				'label'   => esc_html__( 'Discendente: indirizzo della lettura (lo stesso per ogni segno)', 'amata-tema-natale' ),
				'default' => home_url( '/casa-settima-e-casa-undicesima-laltro-come-singolo-laltro-come-collettivita/' ),
			],
		];
	}

	/** @return array<string,array<string,mixed>> */
	private static function next_slots(): array {
		return [
			'full'    => [
				'label'       => esc_html__( 'Bottone principale (tema natale completo)', 'amata-tema-natale' ),
				'text'        => 'Calcola il tuo tema natale completo',
				'url'         => home_url( '/calcola-tema-natale-gratis/' ),
				'primary'     => true,
				'prefill'     => true,
				'description' => esc_html__( 'Se la pagina è su questo sito, il tema completo si apre con i dati già inseriti (passati solo nel browser del visitatore, mai al server).', 'amata-tema-natale' ),
			],
			'consult' => [
				'label'   => esc_html__( 'Secondo link (consulto)', 'amata-tema-natale' ),
				'text'    => 'Vuoi leggerlo con Amata? Prenota un consulto',
				'url'     => home_url( '/consulti-astrologici/' ),
				'primary' => false,
				'prefill' => false,
			],
			'courses' => [
				'label'   => esc_html__( 'Terzo link (corsi)', 'amata-tema-natale' ),
				'text'    => "Impara a leggere il tuo tema: i corsi dell'Accademia Astrea",
				'url'     => home_url( '/accademia-corsi-astrologia/' ),
				'primary' => false,
				'prefill' => false,
			],
		];
	}

	/**
	 * The two share cards of each Ascendant sign, inside this plugin:
	 * assets/share/ascendente-<segno>-story.png (1080 × 1920, passed to the phone's
	 * share sheet) and ascendente-<segno>-feed.png (1080 × 1350, "Salva l'immagine" /
	 * the desktop download); .jpg is accepted as well. Versioned with the plugin, so a
	 * new set of cards is never served stale from a cache. Since 0.6.0 these are the
	 * final cards (design, round 2, ground #1B1A77); assets/share/manifest.json
	 * lists each file with its size and sha256.
	 *
	 * Filter `amata_tn_share_images` (sign key => [ 'story' => url, 'feed' => url ])
	 * overrides any card — e.g. with images from the media library — without a plugin
	 * release. The frontend only ever fetches a same-origin url, so an override must
	 * live on this site.
	 *
	 * @return array<string,array<string,string>> sign key (aries…pisces) => story/feed urls
	 */
	public static function share_images(): array {
		$map = [];
		foreach ( self::SIGN_SLUGS as $key => $slug ) {
			foreach ( [ 'story', 'feed' ] as $kind ) {
				foreach ( [ 'png', 'jpg' ] as $ext ) {
					$rel = "assets/share/ascendente-{$slug}-{$kind}.{$ext}";
					if ( file_exists( AMATA_TN_DIR . $rel ) ) {
						$map[ $key ][ $kind ] = add_query_arg( 'ver', AMATA_TN_VERSION, AMATA_TN_URL . $rel );
						break;
					}
				}
			}
		}
		$filtered = apply_filters( 'amata_tn_share_images', $map );
		$out      = [];
		if ( is_array( $filtered ) ) {
			foreach ( self::SIGN_SLUGS as $key => $slug ) {
				$card = isset( $filtered[ $key ] ) && is_array( $filtered[ $key ] ) ? $filtered[ $key ] : [];
				foreach ( [ 'story', 'feed' ] as $kind ) {
					$url = isset( $card[ $kind ] ) ? esc_url_raw( (string) $card[ $kind ], [ 'http', 'https' ] ) : '';
					if ( '' !== $url ) {
						$out[ $key ][ $kind ] = $url;
					}
				}
			}
		}
		return $out;
	}

	/**
	 * A reading's url for every sign, from a pattern with {segno}: the substituted url
	 * must be http(s) (esc_url_raw runs AFTER the substitution — it would strip the
	 * braces) and, when local, a PUBLISHED post or page (#2688). A sign whose page is
	 * not live is left out, so it shows no link at all.
	 *
	 * @return array{useTable?:bool,bySign?:array<string,string>}
	 */
	private static function resolve_reading( string $pattern ): array {
		$pattern = trim( $pattern );
		if ( '' === $pattern ) {
			return [ 'useTable' => true ];
		}
		$by_sign = [];
		$live    = [];
		foreach ( self::SIGN_SLUGS as $key => $slug ) {
			$url = esc_url_raw( str_replace( '{segno}', $slug, $pattern ), [ 'http', 'https' ] );
			if ( '' === $url ) {
				continue;
			}
			$base = (string) strtok( $url, '#' );
			if ( ! isset( $live[ $base ] ) ) {
				$live[ $base ] = Links::is_live_setting_url( $base );
			}
			if ( $live[ $base ] ) {
				$by_sign[ $key ] = $url;
			}
		}
		return [ 'bySign' => $by_sign ];
	}

	/**
	 * Every string of the config as the visitor must read it. esc_url() (&#038;), kses for users
	 * without unfiltered_html (&amp;), sanitize_text_field() (&lt;) and an editor's own typing
	 * (&rsquo;, &nbsp;) leave character references in the values. Up to 0.6.0 the browser's attribute
	 * decode undid them; the JSON_HEX_* flags (0.6.1, which stop a typed &quot; becoming JSON
	 * structure) mean it no longer does, so they are decoded here, once (the decode
	 * wp_localize_script() applies to its top-level strings). The flags then escape what it produced.
	 *
	 * @param mixed $value
	 * @return mixed
	 */
	private static function decoded_config( $value ) {
		if ( is_array( $value ) ) {
			foreach ( $value as $k => $v ) {
				$value[ $k ] = self::decoded_config( $v );
			}
			return $value;
		}
		return is_string( $value ) ? html_entity_decode( $value, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) : $value;
	}

	/** An http(s) url or '' — the same scheme allowlist as the link table. */
	private static function clean_url( $value ): string {
		$url = is_array( $value ) ? (string) ( $value['url'] ?? '' ) : (string) $value;
		$url = trim( $url );
		return '' === $url ? '' : esc_url_raw( $url, [ 'http', 'https' ] );
	}

	/** "#anchor" (letters, digits, - and _) or an http(s) url, else ''. */
	private static function clean_link( $value ): string {
		$v = trim( (string) $value );
		if ( '' !== $v && '#' === $v[0] ) {
			$anchor = (string) preg_replace( '/[^A-Za-z0-9_\-]/', '', substr( $v, 1 ) );
			return '' === $anchor ? '' : '#' . $anchor;
		}
		return self::clean_url( $v );
	}

	protected function render(): void {
		$settings = $this->get_settings_for_display();
		$show_sm  = ( $settings['show_sun_moon'] ?? 'yes' ) === 'yes';
		$share_on = ( $settings['share_enabled'] ?? 'yes' ) === 'yes';
		$text     = static fn( string $k ): string => sanitize_text_field( (string) ( $settings[ $k ] ?? '' ) );

		$readings = [];
		foreach ( array_keys( self::reading_bodies() ) as $key ) {
			if ( ! in_array( $key, [ 'asc', 'dsc' ], true ) && ! $show_sm ) {
				continue;
			}
			$readings[ $key ] = self::resolve_reading( (string) ( $settings[ "{$key}_url" ] ?? '' ) );
		}

		$items = [];
		foreach ( self::next_slots() as $key => $slot ) {
			$label = $text( "next_{$key}_text" );
			$url   = self::clean_url( $settings[ "next_{$key}_url" ] ?? '' );
			if ( '' === $label || '' === $url ) {
				continue;
			}
			$items[] = [ 'text' => $label, 'url' => $url, 'primary' => (bool) $slot['primary'], 'prefill' => (bool) $slot['prefill'] ];
		}

		$config = [
			'showSunMoon'   => $show_sm,
			'resultHeading' => $text( 'result_heading' ),
			'form'          => [
				'title'             => $text( 'form_title' ),
				'timeHint'          => $text( 'time_hint' ),
				'placeHint'         => $text( 'place_hint' ),
				'unknownTimeText'   => sanitize_textarea_field( (string) ( $settings['unknown_time_text'] ?? '' ) ),
				'unknownTimeAction' => [
					'text' => $text( 'unknown_time_link_text' ),
					'href' => self::clean_link( $settings['unknown_time_link'] ?? '' ),
				],
				'submit'            => $text( 'submit_text' ),
			],
			'readings'      => $readings,
			'dsc'           => [
				'note'     => sanitize_textarea_field( (string) ( $settings['dsc_note'] ?? '' ) ),
				'linkText' => $text( 'dsc_link_text' ),
			],
			'share'         => [
				'enabled' => $share_on,
				'text'    => $text( 'share_text' ),
				'url'     => self::clean_url( $settings['share_url'] ?? '' ),
				'images'  => $share_on ? self::share_images() : [],
			],
			'next'          => [
				'heading' => $text( 'next_heading' ),
				'text'    => sanitize_textarea_field( (string) ( $settings['next_text'] ?? '' ) ),
				'items'   => $items,
			],
		];

		$json = wp_json_encode( self::decoded_config( $config ), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
		?>
		<div
			class="amata-tn-root amata-tn-root--asc"
			id="<?php echo esc_attr( 'amata-asc-' . $this->get_id() ); ?>"
			data-amata-ascendant
			data-config="<?php echo esc_attr( (string) $json ); ?>"
		>
			<noscript>
				<?php esc_html_e( 'Per calcolare l’Ascendente è necessario abilitare JavaScript.', 'amata-tema-natale' ); ?>
			</noscript>
		</div>
		<?php
	}
}
