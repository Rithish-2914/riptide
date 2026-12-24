/* Alert wording shared by the console and the phone page.
   Konkani and Marathi are drafts: have a native speaker check them before a public demo. */
(function (root) {
  const NAMES = {
    Calangute: { hi: 'कलंगुट', kok: 'कळंगूट', mr: 'कळंगुट', ru: 'Калангут' }, Baga: { hi: 'बागा', kok: 'बागा', mr: 'बागा', ru: 'Бага' },
    Morjim: { hi: 'मोरजिम', kok: 'मोरजीं', mr: 'मोरजी', ru: 'Морджим' }, Colva: { hi: 'कोलवा', kok: 'कोलवा', mr: 'कोलवा', ru: 'Колва' },
    Palolem: { hi: 'पालोलेम', kok: 'पाळोळें', mr: 'पाळोळे', ru: 'Палолем' }
  };
  const T = {
    en: ['EN', 'en-IN', 'No active alerts. Always swim between the lifeguard flags.', (b, z) => `⚠ ${b}, Zone ${z}: strong rip current right now. Stay out of the water near the red pole. If you are pulled out, don’t fight it: float, raise your arm, and swim parallel to the shore.`],
    hi: ['हिंदी', 'hi-IN', 'अभी कोई चेतावनी नहीं है। हमेशा लाइफगार्ड के झंडों के बीच तैरें।', (b, z) => `⚠ ${b}, ज़ोन ${z}: अभी तेज़ रिप करंट है। लाल खंभे के पास पानी में न जाएँ। अगर बहने लगें तो घबराएँ नहीं: तैरते रहें, हाथ उठाएँ और किनारे के समानांतर तैरें।`],
    kok: ['कोंकणी', 'hi-IN', 'आतां खंयचोच शिटकावणी ना. सदांच लायफगार्डाच्या बावट्यां मदीं पेंवात.', (b, z) => `⚠ ${b}, झोन ${z}: हांगा आतां उदकाची ओड खूब आसा. तांबड्या खांब्या लागीं उदकांत वचूं नाकात. उदकान ओडून व्हेल्यार भियेवं नाकात: हात वयर करात आनी देगेक समांतर पेंवात.`],
    mr: ['मराठी', 'mr-IN', 'सध्या कोणताही इशारा नाही. नेहमी लाइफगार्डच्या झेंड्यांमध्येच पोहा.', (b, z) => `⚠ ${b}, झोन ${z}: आत्ता जोरदार रिप करंट आहे. लाल खांबाजवळ पाण्यात जाऊ नका. ओढले गेलात तर घाबरू नका: तरंगत राहा, हात वर करा आणि किनाऱ्याला समांतर पोहा.`],
    ru: ['RU', 'ru-RU', 'Сейчас предупреждений нет. Купайтесь только между флагами спасателей.', (b, z) => `⚠ ${b}, зона ${z}: сейчас сильное отбойное течение. Не заходите в воду у красного столба. Если вас уносит, не боритесь: держитесь на воде, поднимите руку и плывите параллельно берегу.`]
  };
  root.ALERTS = {
    langs: Object.keys(T), label: l => T[l][0], voice: l => T[l][1], clear: l => T[l][2],
    warn: (l, beach, zone) => T[l][3]((NAMES[beach] || {})[l] || beach, zone)
  };
})(typeof window !== 'undefined' ? window : globalThis);
