import { Language } from './types';

export const COPY: Record<
  Language,
  {
    greeting: string;
    subtitle: string;
    tabs: {
      discover: string;
      radio: string;
      shop: string;
      scan: string;
      wallet: string;
      more: string;
    };
    earningGateTitle: string;
    earningGateActive: string;
    earningGateEmpty: string;
    scanAction: string;
    listenAction: string;
    endingSoon: string;
    walletSummary: string;
    verifyPhoneBanner: string;
    placeBid: string;
    raiseBid: string;
    cashOutTitle: string;
  }
> = {
  en: {
    greeting: 'Muli shani',
    subtitle: 'Turn everyday Zambian purchases into real rewards.',
    tabs: {
      discover: 'Discover',
      radio: 'Radio',
      shop: 'Shop',
      scan: 'Scan',
      wallet: 'Wallet',
      more: 'More',
    },
    earningGateTitle: 'Your earning gate',
    earningGateActive: 'Active Juzzup unlocked — tune into Zoin Radio to earn GBuzz.',
    earningGateEmpty: 'No active Juzzup yet — scan a receipt or redeem a store code to unlock GBuzz earning.',
    scanAction: 'Scan receipt',
    listenAction: 'Listen & earn',
    endingSoon: 'Marketplace ending soon',
    walletSummary: 'Main wallet',
    verifyPhoneBanner: 'Verify your +260 phone via SMS to earn GBuzz, bid, or cash out.',
    placeBid: 'Place sealed bid',
    raiseBid: 'Raise sealed bid',
    cashOutTitle: 'Mobile money cash-out',
  },
  bem: {
    greeting: 'Muli shani',
    subtitle: 'Sanguleni ifyo mushita mu Zambia ukuba ifya bupe.',
    tabs: {
      discover: 'Sanga',
      radio: 'Radio',
      shop: 'Shita',
      scan: 'Pima',
      wallet: 'Icikwama',
      more: 'Fimbi',
    },
    earningGateTitle: 'Icipata ca bupe',
    earningGateActive: 'Muli na Juzzup — kutikeni ku Zoin Radio pa kuti mupoke GBuzz.',
    earningGateEmpty: 'Tapali Juzzup — pimeni lisiti nangu lembeni code pa kuti mutampe.',
    scanAction: 'Pima lisiti',
    listenAction: 'Kutika radio',
    endingSoon: 'Ifya mwi shita filepwa bwangu',
    walletSummary: 'Icikwama cikalamba',
    verifyPhoneBanner: 'Shininkisheni nambala yenu iya +260 pa SMS pa kuti mupoke GBuzz.',
    placeBid: 'Tuma umutengo',
    raiseBid: 'Kusha umutengo',
    cashOutTitle: 'Tuma ku Mobile Money',
  },
  nya: {
    greeting: 'Muli bwanji',
    subtitle: 'Sinthani zogula zanu ku Zambia kukhala mphotho zenizeni.',
    tabs: {
      discover: 'Pezani',
      radio: 'Radio',
      shop: 'Gulani',
      scan: 'Jambulani',
      wallet: 'Chikwama',
      more: 'Zina',
    },
    earningGateTitle: 'Chipata chanu chopeza mphotho',
    earningGateActive: 'Muli ndi Juzzup — mverani Zoin Radio kuti mupeze GBuzz.',
    earningGateEmpty: 'Palibe Juzzup — jambulani lisiti kapena lowetsani kodi kuti muyambe.',
    scanAction: 'Jambula lisiti',
    listenAction: 'Mvera radio',
    endingSoon: 'Zogulitsa zikutha posachedwa',
    walletSummary: 'Chikwama chachikulu',
    verifyPhoneBanner: 'Tsimikizani nambala yanu ya +260 pa SMS kuti mupeze GBuzz.',
    placeBid: 'Ikani mtengo',
    raiseBid: 'Kwezani mtengo',
    cashOutTitle: 'Tumizani ku Mobile Money',
  },
};

export function formatKwacha(gbuzz: number, gbuzzPerKwacha: number): string {
  const rate = gbuzzPerKwacha > 0 ? gbuzzPerKwacha : 10;
  const kwacha = gbuzz / rate;
  return `K${kwacha.toFixed(2)}`;
}
