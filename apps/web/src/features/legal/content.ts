/**
 * Draft legal texts. Statements here must stay true to what the code does.
 * [Brackets] mark details the business owner must fill in. Not legal advice; for lawyer review.
 */
export type LegalDoc = 'privacy' | 'terms' | 'accessibility';
interface Page { updated: string; sections: { h: string; p: string[] }[] }

export const LEGAL: Record<LegalDoc, { he: Page; en: Page }> = {
  privacy: {
    he: {
      updated: 'טיוטה, עודכנה ב-7 בדצמבר 2026',
      sections: [
        { h: 'בקצרה', p: ['FINORA שומרת את הנתונים הפיננסיים שלך רק בדפדפן שבמכשיר שלך. בגרסה הנוכחית אין לנו שרת שמקבל אותם, ואנחנו לא יכולים לראות אותם.'] },
        { h: 'מי אנחנו', p: ['השירות מופעל על ידי [שם העסק], [מספר עוסק/ח"פ], [כתובת]. לפניות בנושא פרטיות: [כתובת דוא"ל].'] },
        { h: 'איזה מידע נשמר ואיפה', p: [
          'תנועות, חשבונות, כרטיסי אשראי, תקציבים, תשלומים קבועים והגדרות שאתה מזין או מייבא נשמרים במסד הנתונים של הדפדפן (IndexedDB) במכשיר שלך בלבד.',
          'לא נשמר מספר כרטיס אשראי. אפשר לשמור עד 4 ספרות אחרונות, לזיהוי בלבד. לא נשמרות סיסמאות בנק, והשירות לא מתחבר לבנקים או לחברות אשראי.',
          'העדפות תצוגה (שפה ומצב כהה או בהיר) נשמרות באחסון המקומי של הדפדפן.',
          'קבצים שאתה מייבא נקראים בתוך הדפדפן ולא נשלחים לשום מקום.',
        ] },
        { h: 'מידע שעובר לצדדים שלישיים', p: [
          'האתר מאוחסן אצל [ספק האחסון, כרגע GitHub Pages]. כמו כל אתר, ספק האחסון מקבל את כתובת ה-IP ופרטי הדפדפן שלך כשהדף נטען.',
          'הגופנים נטענים כרגע מ-Google Fonts, ולכן גם Google מקבלת את כתובת ה-IP שלך בטעינת הדף. אנחנו מתכננים לאחסן את הגופנים בעצמנו.',
          'אנחנו לא משתמשים בכלי מעקב, פרסום או אנליטיקה.',
        ] },
        { h: 'גיבוי, מחיקה וייצוא', p: [
          'הנתונים שלך שייכים לך. אפשר להוריד קובץ גיבוי מלא או קובץ CSV בכל רגע, במסך ייבוא וייצוא.',
          'מחיקת נתוני האתר מהדפדפן מוחקת את כל המידע. בלי קובץ גיבוי אי אפשר לשחזר אותו, כי אין לנו עותק.',
        ] },
        { h: 'שינויים במדיניות', p: ['אם נוסיף שירותי ענן (למשל סנכרון בין מכשירים במסלול PRO), נעדכן את המדיניות לפני שהשירות יופעל, ונבקש את הסכמתך.'] },
      ],
    },
    en: {
      updated: 'Draft, updated 7 December 2026',
      sections: [
        { h: 'In short', p: ['FINORA keeps your financial data only in the browser on your device. In the current version we have no server that receives it, and we cannot see it.'] },
        { h: 'Who we are', p: ['The service is operated by [business name], [registration number], [address]. Privacy contact: [email].'] },
        { h: 'What is stored, and where', p: [
          'Transactions, accounts, credit cards, budgets, recurring payments and settings that you enter or import are stored in your browser\'s database (IndexedDB), on your device only.',
          'No credit card number is stored. You may save up to the last 4 digits, for identification only. No bank passwords are stored, and the service does not connect to banks or card issuers.',
          'Display preferences (language, dark or light mode) are stored in the browser\'s local storage.',
          'Files you import are read inside the browser and are not sent anywhere.',
        ] },
        { h: 'Information that reaches third parties', p: [
          'The site is hosted by [hosting provider, currently GitHub Pages]. Like any website, the host receives your IP address and browser details when the page loads.',
          'Fonts are currently loaded from Google Fonts, so Google also receives your IP address when the page loads. We plan to host the fonts ourselves.',
          'We use no tracking, advertising or analytics tools.',
        ] },
        { h: 'Backup, deletion and export', p: [
          'Your data belongs to you. You can download a full backup file or a CSV file at any time, in Import & export.',
          'Clearing the site\'s data from your browser deletes everything. Without a backup file it cannot be recovered, because we hold no copy.',
        ] },
        { h: 'Changes', p: ['If we add cloud services (such as syncing between devices in the PRO plan), we will update this policy before the service is turned on, and ask for your consent.'] },
      ],
    },
  },
  terms: {
    he: {
      updated: 'טיוטה, עודכנה ב-7 בדצמבר 2026',
      sections: [
        { h: 'השירות', p: ['FINORA היא כלי לניהול כלכלי אישי: רישום, חישוב והצגה של נתונים שאתה מזין. השירות מופעל על ידי [שם העסק].'] },
        { h: 'לא ייעוץ פיננסי', p: ['החישובים, התחזיות, ההערכות והתובנות נועדו לעזור לך להבין את המצב שלך. הם לא ייעוץ פיננסי, השקעות, מס או משפטי, ואינם דירוג אשראי. תחזיות מסומנות ככאלה ואינן ודאיות.'] },
        { h: 'הנתונים שלך ואחריותך', p: [
          'הנתונים נשמרים במכשיר שלך בלבד. האחריות לגבות אותם היא שלך, ולשם כך יש במערכת קובץ גיבוי.',
          'דיוק החישובים תלוי בדיוק הנתונים שהוזנו. יתרות מוזנות ידנית ואינן מתעדכנות מהבנק.',
        ] },
        { h: 'רישיונות ומנויים', p: ['[תנאי המסלולים: חינמי, STANDARD לכל החיים לגרסה ראשית, PRO במנוי. מחירים, תקופת ביטול והחזרים לפי דין, ומה כולל רישיון לגרסה ראשית — ייקבעו לפני ההשקה.]'] },
        { h: 'הגבלת אחריות', p: ['[סעיף הגבלת אחריות — לניסוח על ידי עורך דין.]'] },
        { h: 'דין ושיפוט', p: ['[הדין החל ומקום השיפוט — לקביעה על ידי עורך דין.]'] },
      ],
    },
    en: {
      updated: 'Draft, updated 7 December 2026',
      sections: [
        { h: 'The service', p: ['FINORA is a personal finance tool: it records, calculates and displays data that you enter. The service is operated by [business name].'] },
        { h: 'Not financial advice', p: ['Calculations, forecasts, estimates and insights are meant to help you understand your situation. They are not financial, investment, tax or legal advice, and not a credit rating. Forecasts are labelled as such and are not certain.'] },
        { h: 'Your data and your responsibility', p: [
          'Your data is stored on your device only. Backing it up is your responsibility; the app provides a backup file for this.',
          'Results are only as accurate as the data entered. Balances are entered by hand and do not update from your bank.',
        ] },
        { h: 'Licenses and subscriptions', p: ['[Plan terms: Free, STANDARD lifetime license per major version, PRO subscription. Prices, cancellation period and refunds as required by law, and what a major-version license includes — to be set before launch.]'] },
        { h: 'Limitation of liability', p: ['[Limitation of liability clause — to be drafted by a lawyer.]'] },
        { h: 'Governing law', p: ['[Governing law and jurisdiction — to be set by a lawyer.]'] },
      ],
    },
  },
  accessibility: {
    he: {
      updated: 'טיוטה, עודכנה ב-7 בדצמבר 2026',
      sections: [
        { h: 'המחויבות שלנו', p: ['אנחנו פועלים כדי ש-FINORA תהיה נגישה לכל המשתמשים, כולל אנשים עם מוגבלות, בהתאם לתקן הישראלי 5568 ולהנחיות WCAG ברמה AA.'] },
        { h: 'מה כבר נעשה', p: [
          'עברית מלאה מימין לשמאל ואנגלית משמאל לימין. ניווט מלא במקלדת עם סימון מיקוד ברור. תוויות לכל שדה ולכל כפתור אייקון, עבור קוראי מסך.',
          'ניגודיות צבעים שנבחרה לפי WCAG AA, במצב כהה ובמצב בהיר. הכנסה והוצאה מסומנות גם בסימן ולא רק בצבע. מטרות לחיצה בגודל 44 פיקסלים לפחות.',
          'אנימציות קצרות, והן נכבות אוטומטית כשבמכשיר מוגדרת העדפה להפחתת תנועה.',
          'בדיקות נגישות אוטומטיות (axe) רצות לפני כל פרסום גרסה.',
        ] },
        { h: 'מגבלות ידועות', p: ['טרם בוצעה בדיקת נגישות ידנית מלאה על ידי מורשה נגישות. [תאריך הבדיקה ותוצאותיה יעודכנו כאן.]'] },
        { h: 'פנייה בנושא נגישות', p: ['רכז/ת הנגישות: [שם], טלפון: [מספר], דוא"ל: [כתובת]. נשמח לקבל כל הערה, ונחזור אליך תוך [מספר] ימי עבודה.'] },
      ],
    },
    en: {
      updated: 'Draft, updated 7 December 2026',
      sections: [
        { h: 'Our commitment', p: ['We work to make FINORA accessible to everyone, including people with disabilities, in line with Israeli Standard 5568 and WCAG level AA.'] },
        { h: 'What is in place', p: [
          'Full Hebrew right-to-left and English left-to-right. Full keyboard navigation with a clear focus outline. Labels on every field and icon button, for screen readers.',
          'Color contrast chosen to WCAG AA in dark and light modes. Income and expenses are marked with a sign, not by color alone. Touch targets of at least 44 pixels.',
          'Short animations, switched off automatically when the device asks for reduced motion.',
          'Automated accessibility checks (axe) run before every release.',
        ] },
        { h: 'Known limitations', p: ['A full manual audit by a certified accessibility expert has not been done yet. [Date and results will be added here.]'] },
        { h: 'Contact', p: ['Accessibility coordinator: [name], phone: [number], email: [address]. We welcome every comment and will reply within [number] business days.'] },
      ],
    },
  },
};
