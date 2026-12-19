// Which video of a YouTube list is about which place, so a gate screen can start a
// list with the video of the city its flight goes to. Keyed by the list, then by the
// video (a video keeps its id when the list is put in another order). The codes are
// the airports the video is for: a video about a province, a state or a country
// stands for its airports that have no video of their own. Read from the titles of
// the lists on YouTube on 19 December 2026. The other videos of a list that is here
// play at random between the turns of the city; a list that is not here plays in order.
window.FIDS_AD_CITY_VIDEOS = {
  // Air Canada, Nice travels (English)
  'PL361KjVt-YbLqNnKC78j1NsK4JZtIMsCw': {
    'q9dvA2eZzT4': 'HNL', // Honolulu
    'imGAm98gODM': 'BOS', // Boston
    '5BEgkjdVI3E': 'LAS', // Las Vegas
    'KPSf6zBVxP8': 'LAX SFO SAN SNA SMF PSP SJC OAK ONT BUR LGB', // California
    'jbSVH1Ye-7s': 'MCO FLL MIA TPA RSW PBI JAX SRQ EYW PNS', // Florida
    'VxDwc0dgbcg': 'BCN', // Barcelona
    'NXzPZLaRgyM': 'YOW', // Ottawa
    'fMtmFk1zhO4': 'VIE', // Vienna
    '2WmFWFGLpVE': 'UIO', // Quito
    'jZkFgdvV3U8': 'NTE', // Nantes
    'ZISbd-9QIEk': 'ZRH GVA BSL', // Switzerland
    'rzma-NGbrPE': 'CTS', // Sapporo
    '5LMtKwKNYCo': 'ATH', // Athens
    'bd37_SuQPtM': 'BER', // Berlin
    '9GILTnBh1Gw': 'BRU', // Brussels
    'HFO02YC66_o': 'CTA PMO TPS', // Sicily
    'wXT-Zhp370Q': 'CDG ORY', // Paris
    'NFM-Cs2E8_c': 'JFK LGA EWR', // New York City
    '7cXqwIwV2i4': 'BUD', // Budapest
    'aXUH9Tz6KKw': 'PDL TER', // Azores
    'NyqBboGDNUQ': 'CPH', // Copenhagen
    'o4lOs3h0X-Y': 'FDF', // Martinique
    'KmZ4jMNtCRc': 'SYD BNE MEL', // Australia
    'rLxqlfEIcwA': 'SCL', // Santiago
    'sRaJ9XRjEhY': 'NAS GGT FPO ELH', // Bahamas
    'S5J26x1hFMM': 'SYD BNE MEL', // Australia
    'UYvbKPufKfQ': 'ICN GMP', // Seoul
    'lo3aMnrYd3U': 'SIN', // Singapore
    'mWmGVvOCHTY': 'LHR LGW STN LCY LTN', // London
    '3YJ6ye6MyFs': 'GDL', // Guadalajara
    'D9kZNXBq6S8': 'YYZ YTZ', // Toronto
    'R6u9aoCyuR8': 'GUA', // Guatemala
    'bLcaTH-mV5g': 'GIG SDU', // Rio de Janeiro
    'br_XXFqGVsY': 'HND NRT', // Tokyo
    'mGPZQhAb-yU': 'YDF YQX YYR YWK YJT', // Newfoundland & Labrador
    'Bq40UvzJTGQ': 'PMI', // Mallorca
    'FYEUBDOg_LI': 'LYS', // Lyon
    'ftbKSINl-eA': 'YUL YHU', // Montréal
    'GNKBqInHooM': 'YVR YXX', // Vancouver
    'qKBFIZhB8Vc': 'YYC YEG YMM YQU YQL YXH', // Alberta
    'eFscPpw8Gns': 'YYJ YLW YXS YKA YXJ YQQ YXT YPR YCG YYF YXC YYD YZT YZP YWL YDQ YBL', // British Columbia
    'WWj7dhXE7Xc': 'PTP', // Guadeloupe
    'ZCvW2P0P7XQ': 'DUB SNN ORK', // Ireland
    'ExeMEBvD2XU': 'LIM CUZ', // Peru
    'wBH9rS230KU': 'EZE AEP', // Buenos Aires
    'MS6GHcNsAvQ': 'YHZ YQM YFC YSJ YYG YQY YQB YBG YUY YVO YZV YGP YGR YMT YYY YXU YWG YQR YXE YQT YSB YAM YTS YGK YQG YYB YXY YEV YFB YVP', // Canada
    '0kqKOH_p9vU': 'SJO LIR', // Costa Rica
    'EcuEA8_1_eU': 'NAP', // Naples
    'BnWQFmKTlcw': 'MNL CEB', // Philippines
    'CsFO6bwBBrw': 'YYT', // St. John's
    'LQd6dMuKmHA': 'YZF', // Yellowknife
    'xE7qjZEyZcU': 'BKK DMK', // Bangkok
    'ar-DpN0tZIU': 'OPO', // Porto
  },
  // Air Canada, Bien voyager (French)
  'PL361KjVt-YbJ9rU7cwcvSj-LJ2oRfFZmP': {
    'kD4JlhUV_Q4': 'HNL', // Honolulu
    'tGCU_K1QqYw': 'BOS', // Boston
    'dLS_kFTBC1k': 'LAS', // Las Vegas
    'N_omPNFK25c': 'LAX SFO SAN SNA SMF PSP SJC OAK ONT BUR LGB', // Californie
    'ViMVvuI0B_o': 'MCO FLL MIA TPA RSW PBI JAX SRQ EYW PNS', // Floride
    'vHUUGI20Im4': 'BCN', // Barcelone
    'Mid2r3jT7pU': 'YOW', // Ottawa
    'BeS-a81fHhk': 'VIE', // Vienna
    'iY2RIVHaUcE': 'UIO', // Quito
    'DnX5NhrbjNg': 'NTE', // Nantes
    'GPsciKEH0YQ': 'ZRH GVA BSL', // Suisee
    '1E4CUzKqE1o': 'CTS', // Sapporo
    'OA-Nsia2HV0': 'ATH', // Athènes
    'WhKnIzps4TQ': 'BER', // Berlin
    '4jorsbdI-F4': 'BRU', // Bruxelles
    '4EiB9TofmQc': 'CTA PMO TPS', // Sicile
    '15gRBoEwWv0': 'CDG ORY', // Paris
    'Knoqqz5-LTs': 'JFK LGA EWR', // New York
    '9lkkmiifUIc': 'BUD', // Budapest
    'G0TzzhYwl9M': 'PDL TER', // Açores
    'ipbNKFtVLMU': 'CPH', // Copenhague
    '7deklk4KzKE': 'FDF', // Martinique
    'DT6j_aNX9uY': 'SYD BNE MEL', // Australie
    'eoPMwAkyyLM': 'ICN GMP', // Séoul
    'yOwj96mNjck': 'GIG SDU', // Rio de Janeiro
    '2p-sOweokQE': 'NAS GGT FPO ELH', // Bahamas
    '4F7hF1VzyyU': 'SYD BNE MEL', // Australie
    'CT17aVU0sF8': 'HND NRT', // Tokyo
    'MGH-Up3D8hE': 'LHR LGW STN LCY LTN', // Londres
    'P2LAojKMxBA': 'SIN', // Singapour
    'PoxPx-sIAS0': 'GDL', // Guadalajara
    'Ua4o6wofEcw': 'YDF YQX YYR YWK YJT', // Terre-Neuve-et-Labrador
    'W9psm0674Mg': 'YYZ YTZ', // Toronto
    'axJjmEJD3fM': 'SCL', // Santiago
    'cE4JCt1S7qg': 'GUA', // Guatemala
    'PiZnKjZvfho': 'PMI', // Majorque
    'UgB_6gpf0Kk': 'LYS', // Lyon
    'm4JzH5FdIl4': 'YUL YHU', // Montréal
    'gabQNoQsT44': 'YVR YXX', // Vancouver
    'HXvXmpeHrRc': 'YYC YEG YMM YQU YQL YXH', // Alberta
    'pk34A7awD3I': 'YYJ YLW YXS YKA YXJ YQQ YXT YPR YCG YYF YXC YYD YZT YZP YWL YDQ YBL', // Colombie-Britannique
    'FySfGQLVxm4': 'PTP', // Guadeloupe
    'OhEa8S8eBbo': 'DUB SNN ORK', // Irlande
    'oBBIKm-l3Ak': 'LIM CUZ', // Pérou
    'iLwo8qX_gHU': 'EZE AEP', // Buenos Aires
    'FC8LqYPV_ls': 'YHZ YQM YFC YSJ YYG YQY YQB YBG YUY YVO YZV YGP YGR YMT YYY YXU YWG YQR YXE YQT YSB YAM YTS YGK YQG YYB YXY YEV YFB YVP', // Canada
    'SCjJhkrCO6w': 'NAP', // Naples
    'BxqhrzA3uOM': 'SJO LIR', // Costa Rica
    'eTt4Hy_sWsE': 'MNL CEB', // Philippines
    'qCu9TpqvBAs': 'YYT', // St. John's
    '2JOfq6Oadis': 'YZF', // Yellowknife
    'mZYpUQQ5exE': 'BKK DMK', // Bangkok
    'hFmPGVZqopI': 'OPO', // Porto
  },
  // Porter, New Brunswick
  'PL4KCaIm0vYQCW56pJR5o60lJA_gJJfLhO': {
    'thb5rjKQJ2Y': 'YQM', // Moncton
    'QoHmqoi1p0E': 'YFC', // Fredericton
    '6NRhRwUeY58': 'YSJ', // Saint John
  },
};

// The language of each of those lists: on a gate with two of them for the same city,
// the language the board puts first leads (English, French at a Quebec airport).
window.FIDS_AD_LIST_LANG = {
  'PL361KjVt-YbLqNnKC78j1NsK4JZtIMsCw': 'en',
  'PL361KjVt-YbJ9rU7cwcvSj-LJ2oRfFZmP': 'fr',
  'PL4KCaIm0vYQCW56pJR5o60lJA_gJJfLhO': 'en',
};
