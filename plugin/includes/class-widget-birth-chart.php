<?php
namespace Amata\TemaNatale;

use Elementor\Controls_Manager;
use Elementor\Widget_Base;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Widget_Birth_Chart extends Widget_Base {

	public function get_name(): string {
		return 'amata_birth_chart';
	}

	public function get_title(): string {
		return esc_html__( 'Tema Natale', 'amata-tema-natale' );
	}

	public function get_icon(): string {
		return 'eicon-spin-double';
	}

	public function get_categories(): array {
		return [ 'amata' ];
	}

	public function get_keywords(): array {
		return [ 'astrologia', 'tema natale', 'oroscopo', 'chart', 'birth' ];
	}

	public function get_script_depends(): array {
		return [ Assets::HANDLE_JS ];
	}

	public function get_style_depends(): array {
		return [ Assets::HANDLE_CSS ];
	}

	protected function register_controls(): void {

		$this->start_controls_section(
			'section_defaults',
			[
				'label' => esc_html__( 'Impostazioni predefinite', 'amata-tema-natale' ),
			]
		);

		$this->add_control(
			'house_system',
			[
				'label'   => esc_html__( 'Sistema delle case', 'amata-tema-natale' ),
				'type'    => Controls_Manager::SELECT,
				'default' => 'placidus',
				'options' => [
					'placidus'   => 'Placidus',
					'koch'       => 'Koch',
					'equal'      => 'Equal',
					'whole_sign' => 'Whole Sign',
					'campanus'   => 'Campanus',
					'regiomontanus' => 'Regiomontanus',
				],
			]
		);

		$this->add_control(
			'allow_house_switch',
			[
				'label'        => esc_html__( 'Permetti al visitatore di cambiare sistema', 'amata-tema-natale' ),
				'type'         => Controls_Manager::SWITCHER,
				'default'      => 'yes',
				'label_on'     => esc_html__( 'Sì', 'amata-tema-natale' ),
				'label_off'    => esc_html__( 'No', 'amata-tema-natale' ),
			]
		);

		$this->end_controls_section();

		$this->start_controls_section(
			'section_links',
			[
				'label' => esc_html__( 'Approfondimenti', 'amata-tema-natale' ),
			]
		);

		$this->add_control(
			'links_notice',
			[
				'type' => Controls_Manager::RAW_HTML,
				'raw'  => sprintf(
					/* translators: %s: link to the settings screen */
					esc_html__( 'I collegamenti agli articoli si gestiscono in %s — valgono per tutto il sito, non solo per questa pagina.', 'amata-tema-natale' ),
					'<a href="' . esc_url( admin_url( 'options-general.php?page=amata-tema-natale' ) ) . '" target="_blank">'
						. esc_html__( 'Impostazioni → Tema Natale', 'amata-tema-natale' ) . '</a>'
				),
				'content_classes' => 'elementor-descriptor',
			]
		);

		$this->add_control(
			'deep_dive_enabled',
			[
				'label'   => esc_html__( 'Mostra le schede “Approfondisci il tuo tema”', 'amata-tema-natale' ),
				'type'    => Controls_Manager::SWITCHER,
				'default' => 'yes',
			]
		);

		$this->add_control(
			'index_enabled',
			[
				'label'       => esc_html__( 'Mostra l’indice completo degli articoli', 'amata-tema-natale' ),
				'type'        => Controls_Manager::SWITCHER,
				'default'     => 'yes',
				'description' => esc_html__( 'Elenco statico di tutti gli articoli collegati. A differenza delle schede, che compaiono solo dopo il calcolo, questo elenco è nel codice della pagina e quindi visibile ai motori di ricerca.', 'amata-tema-natale' ),
			]
		);

		$this->add_control(
			'index_heading',
			[
				'label'     => esc_html__( 'Titolo dell’indice', 'amata-tema-natale' ),
				'type'      => Controls_Manager::TEXT,
				'default'   => esc_html__( 'Gli approfondimenti sul tema natale', 'amata-tema-natale' ),
				'condition' => [ 'index_enabled' => 'yes' ],
			]
		);

		$this->end_controls_section();

		$this->start_controls_section(
			'section_cta',
			[
				'label' => esc_html__( 'Call to action', 'amata-tema-natale' ),
			]
		);

		$this->add_control(
			'cta_enabled',
			[
				'label'   => esc_html__( 'Mostra CTA sotto il chart', 'amata-tema-natale' ),
				'type'    => Controls_Manager::SWITCHER,
				'default' => 'yes',
			]
		);

		$this->add_control(
			'cta_heading',
			[
				'label'     => esc_html__( 'Titolo CTA', 'amata-tema-natale' ),
				'type'      => Controls_Manager::TEXT,
				'default'   => esc_html__( 'Vuoi una lettura professionale del tuo tema natale?', 'amata-tema-natale' ),
				'condition' => [ 'cta_enabled' => 'yes' ],
			]
		);

		$this->add_control(
			'cta_text',
			[
				'label'     => esc_html__( 'Testo bottone', 'amata-tema-natale' ),
				'type'      => Controls_Manager::TEXT,
				'default'   => esc_html__( 'Prenota un consulto con Amata', 'amata-tema-natale' ),
				'condition' => [ 'cta_enabled' => 'yes' ],
			]
		);

		$this->add_control(
			'cta_url',
			[
				'label'       => esc_html__( 'URL', 'amata-tema-natale' ),
				'type'        => Controls_Manager::URL,
				'default'     => [
					'url'         => 'https://www.amatagioviale.it/consulti-astrologici/',
					'is_external' => false,
					'nofollow'    => false,
				],
				'placeholder' => 'https://www.amatagioviale.it/consulti-astrologici/',
				'condition'   => [ 'cta_enabled' => 'yes' ],
			]
		);

		$this->end_controls_section();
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

	protected function render(): void {
		$settings = $this->get_settings_for_display();

		$instance_id = 'amata-tn-' . $this->get_id();

		$config = [
			'houseSystem'      => $settings['house_system'] ?? 'placidus',
			'allowHouseSwitch' => ( $settings['allow_house_switch'] ?? 'yes' ) === 'yes',
			'showDeepDive'     => ( $settings['deep_dive_enabled'] ?? 'yes' ) === 'yes',
			'cta'              => null,
		];

		if ( ( $settings['cta_enabled'] ?? 'yes' ) === 'yes' ) {
			$url = $settings['cta_url']['url'] ?? '';
			if ( ! empty( $url ) ) {
				$config['cta'] = [
					'heading'    => $settings['cta_heading'] ?? '',
					'text'       => $settings['cta_text'] ?? '',
					'url'        => esc_url( $url ),
					'isExternal' => ! empty( $settings['cta_url']['is_external'] ),
					'nofollow'   => ! empty( $settings['cta_url']['nofollow'] ),
				];
			}
		}

		$json = wp_json_encode( self::decoded_config( $config ), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
		?>
		<div
			class="amata-tn-root"
			id="<?php echo esc_attr( $instance_id ); ?>"
			data-amata-birth-chart
			data-config="<?php echo esc_attr( $json ); ?>"
		>
			<noscript>
				<?php esc_html_e( 'Per utilizzare il calcolatore del tema natale è necessario abilitare JavaScript.', 'amata-tema-natale' ); ?>
			</noscript>
		</div>
		<?php
		if ( ( $settings['index_enabled'] ?? 'yes' ) === 'yes' ) {
			self::render_index( (string) ( $settings['index_heading'] ?? '' ) );
		}
	}

	/**
	 * Static list of every article the link table points at.
	 *
	 * The in-chart links are painted by JavaScript only after a visitor submits the
	 * birth form, so a crawler never reaches them and they carry no SEO weight at all.
	 * This block is plain markup in the page source, which is what turns the calculator
	 * into an internal-linking hub for the articles rather than a dead end.
	 */
	private static function render_index( string $heading ): void {
		$articles = Links::articles();
		// 0.8.9: Amata's asteroid and fixed-star articles, in two groups under the list (owner, 2026-12-12)
		$groups = Links::conjunction_articles();
		$titled = [
			'asteroids' => __( 'Asteroidi', 'amata-tema-natale' ),
			'stars'     => __( 'Stelle fisse', 'amata-tema-natale' ),
		];
		if ( empty( $articles ) && empty( $groups['asteroids'] ) && empty( $groups['stars'] ) ) {
			return;
		}
		?>
		<nav class="amata-tn-index" aria-label="<?php esc_attr_e( 'Approfondimenti sul tema natale', 'amata-tema-natale' ); ?>">
			<?php if ( '' !== $heading ) : ?>
				<h3 class="amata-tn-index__title"><?php echo esc_html( $heading ); ?></h3>
			<?php endif; ?>
			<?php if ( ! empty( $articles ) ) : ?>
			<ul class="amata-tn-index__list">
				<?php foreach ( $articles as $a ) : ?>
					<li><a href="<?php echo esc_url( $a['url'] ); ?>" target="_blank" rel="noopener noreferrer"><?php echo esc_html( $a['label'] ); ?></a></li>
				<?php endforeach; ?>
			</ul>
			<?php endif; ?>
			<?php foreach ( $titled as $key => $group_title ) : ?>
				<?php if ( ! empty( $groups[ $key ] ) ) : ?>
			<h4 class="amata-tn-index__group-title"><?php echo esc_html( $group_title ); ?></h4>
			<ul class="amata-tn-index__list amata-tn-index__list--<?php echo esc_attr( $key ); ?>">
					<?php foreach ( $groups[ $key ] as $a ) : ?>
					<li><a href="<?php echo esc_url( $a['url'] ); ?>" target="_blank" rel="noopener noreferrer"><?php echo esc_html( $a['label'] ); ?></a></li>
					<?php endforeach; ?>
			</ul>
				<?php endif; ?>
			<?php endforeach; ?>
		</nav>
		<?php
	}
}
