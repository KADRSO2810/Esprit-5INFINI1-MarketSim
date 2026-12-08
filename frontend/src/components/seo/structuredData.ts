import landingData from '../../content/landingData.json';

export function buildHomeJsonLd(siteUrl: string): Array<Record<string, unknown>> {
  const cleanUrl = siteUrl.replace(/\/+$/, '');
  const ogImage = `${cleanUrl}${landingData.brand.ogImagePath}`;

  return [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: landingData.brand.fullName,
      alternateName: landingData.brand.name,
      url: `${cleanUrl}/`,
      inLanguage: 'fr-FR',
      description: landingData.seo.home.description,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: landingData.brand.fullName,
      url: `${cleanUrl}/`,
      logo: `${cleanUrl}/icon-512.png`,
      description: landingData.brand.tagline,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: landingData.brand.fullName,
      url: `${cleanUrl}/`,
      image: ogImage,
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web',
      browserRequirements: 'Requires JavaScript. Modern HTML5 browser.',
      inLanguage: 'fr-FR',
      isAccessibleForFree: true,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'EUR',
      },
      description: landingData.seo.home.description,
      featureList: landingData.features.map((f) => f.title),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: landingData.faq.items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    },
  ];
}
