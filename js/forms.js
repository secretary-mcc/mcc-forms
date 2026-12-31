/* ─────────────────────────────────────────────────────────────
   MCC Forms — form definitions
   Every form is just data. To add a form, copy one of these blocks.

   step:   { section, title, hint?, when?(data), fields:[…] }
           or { type:'agree', section, title, points:[…], quote?, checks:[…] }
   field:  { id, label, type, required?, w?, placeholder?, options? }
     type: text | email | tel | date | time | number | textarea |
           select | choice (one answer, big buttons) | multi (many answers)
     w:    'full' (default) | 'half' | 'third'
   signatures: [{ id, role, name(data), required? }]
   office: lines printed blank on the PDF for staff to complete.
   ───────────────────────────────────────────────────────────── */
(function () {
  const VENUES = [
    { value: 'MCC Masjid – Elston Ave, Chicago', label: 'MCC Masjid – Elston', desc: '4380 N. Elston Ave, Chicago' },
    { value: 'MEC – Morton Grove', label: 'MEC – Morton Grove', desc: '8601 Menard Ave, Morton Grove' }
  ];
  const MARITAL = ['Single (never married)', 'Divorced', 'Widowed'];
  const MUSLIM = [
    { value: 'Yes', label: 'Yes' },
    { value: 'No – converting before nikah', label: 'Not yet', desc: 'Shahada is required before the ceremony' }
  ];
  const YESNO = ['Yes', 'No'];
  const full = (d, a, b) => [d[a], d[b]].filter(Boolean).join(' ');

  const person = (key, Section, who) => [
    {
      section: Section,
      title: `Tell us about the ${who}.`,
      fields: [
        { id: `${key}_first`, label: 'First name', type: 'text', required: true, w: 'half', cap: 'words' },
        { id: `${key}_last`, label: 'Last name', type: 'text', required: true, w: 'half', cap: 'words' },
        { id: `${key}_dob`, label: 'Date of birth', type: 'date', required: true, w: 'half', past: true },
        { id: `${key}_nationality`, label: 'Nationality / country of origin', type: 'text', w: 'half', cap: 'words' }
      ]
    },
    {
      section: Section,
      title: `How can we reach the ${who}?`,
      fields: [
        { id: `${key}_phone`, label: 'Mobile phone', type: 'tel', required: true },
        { id: `${key}_email`, label: 'Email', type: 'email', required: true }
      ]
    },
    {
      section: Section,
      title: `What is the ${who}’s marital status?`,
      fields: [{ id: `${key}_marital_status`, label: 'Marital status', type: 'choice', required: true, options: MARITAL }]
    },
    {
      section: Section,
      title: `Is the ${who} Muslim?`,
      fields: [{ id: `${key}_muslim`, label: 'Is Muslim', type: 'choice', required: true, options: MUSLIM }]
    }
  ];

  const witness = (n) => ({
    section: `Witness ${n}`,
    title: `Who is witness ${n}?`,
    hint: n === 1 ? 'Two adult Muslim witnesses are required. If you don’t have witnesses, leave a note at the end and MCC can help arrange them.' : '',
    fields: [
      { id: `witness${n}_name`, label: 'Full name', type: 'text', required: true, cap: 'words' },
      { id: `witness${n}_address`, label: 'Home address', type: 'text', placeholder: 'Street, city, state, ZIP' },
      { id: `witness${n}_phone`, label: 'Phone', type: 'tel' }
    ]
  });

  const hasLicense = (d) => /^(Yes|Already)/.test(d.marriage_license || '');

  window.MCC_FORMS = [
    /* ═════════════ NIKAH ═════════════ */
    {
      id: 'nikah',
      code: 'NK',
      icon: 'rings',
      title: 'Nikah',
      tagline: 'Marriage ceremony & certificate',
      minutes: 7,
      pdfTitle: 'Nikah (Marriage) Request & Certificate Information',
      intro: {
        lead: 'May Allah bless your union. We’ll collect what the Imam needs for your ceremony and certificate.',
        need: ['Details for the groom and the bride', 'The wali (bride’s guardian) and two witnesses', 'The mahr you have agreed on', 'Your marriage license, if you have one']
      },
      steps: [
        {
          section: 'Ceremony',
          title: 'Where will the nikah take place?',
          fields: [{
            id: 'ceremony_location', label: 'Ceremony location', type: 'choice', required: true,
            options: [...VENUES, { value: 'Off-site (Imam travels)', label: 'Off-site', desc: 'The Imam travels to your venue' }]
          }]
        },
        {
          section: 'Ceremony',
          when: (d) => /^Off-site/.test(d.ceremony_location || ''),
          title: 'What is the venue address?',
          fields: [{ id: 'offsite_address', label: 'Venue address', type: 'text', required: true, placeholder: 'Street, city, state, ZIP' }]
        },
        {
          section: 'Ceremony',
          title: 'When would you like the ceremony?',
          hint: 'Your date is confirmed once MCC staff contact you.',
          fields: [
            { id: 'ceremony_date', label: 'Preferred date', type: 'date', required: true, w: 'half' },
            { id: 'ceremony_date_alt', label: 'Alternate date (optional)', type: 'date', w: 'half' },
            { id: 'ceremony_time', label: 'Preferred time', type: 'select', w: 'half', options: ['Morning (before Dhuhr)', 'After Dhuhr', 'After Asr', 'After Maghrib', 'Flexible'] },
            { id: 'expected_guests', label: 'Expected guests', type: 'select', w: 'half', options: ['Immediate family only (under 20)', 'Small (20–50)', 'Medium (50–150)', 'Large (150+)'] }
          ]
        },
        ...person('groom', 'Groom', 'groom'),
        ...person('bride', 'Bride', 'bride'),
        {
          section: 'The couple',
          title: 'Where will the couple live?',
          hint: 'This is the joint address printed on the nikah certificate.',
          fields: [
            { id: 'joint_street', label: 'Street address', type: 'text', required: true, cap: 'words' },
            { id: 'joint_city', label: 'City', type: 'text', required: true, w: 'half', cap: 'words' },
            { id: 'joint_state', label: 'State', type: 'text', required: true, w: 'quarter', value: 'IL', cap: 'characters' },
            { id: 'joint_zip', label: 'ZIP', type: 'text', required: true, w: 'quarter', numeric: true }
          ]
        },
        {
          section: 'Wali',
          title: 'Who is the bride’s wali?',
          hint: 'The wali (guardian) must be present at the ceremony.',
          fields: [
            { id: 'wali_first', label: 'First name', type: 'text', required: true, w: 'half', cap: 'words' },
            { id: 'wali_last', label: 'Last name', type: 'text', required: true, w: 'half', cap: 'words' },
            { id: 'wali_relation', label: 'Relationship to bride', type: 'select', required: true, w: 'half', options: ['Father', 'Brother', 'Uncle (paternal)', 'Grandfather (paternal)', 'MCC Imam (no male relative available)', 'Other'] },
            { id: 'wali_phone', label: 'Phone', type: 'tel', required: true, w: 'half' }
          ]
        },
        witness(1),
        witness(2),
        {
          section: 'Mahr',
          title: 'What mahr has been agreed?',
          hint: 'The mahr is the bride’s right and must be agreed by both parties.',
          fields: [
            { id: 'mahr_amount', label: 'Mahr amount or description', type: 'text', required: true, placeholder: 'e.g. $5,000, a gold ring' },
            { id: 'mahr_now', label: 'Paid now', type: 'text', w: 'half', placeholder: '$', money: true },
            { id: 'mahr_later', label: 'To be paid later', type: 'text', w: 'half', placeholder: '$', money: true }
          ]
        },
        {
          section: 'Civil marriage',
          title: 'Do you have a civil marriage license?',
          hint: 'A license from the County Clerk is needed before MCC can sign as officiant for a civil marriage.',
          fields: [{
            id: 'marriage_license', label: 'Marriage license', type: 'choice', required: true,
            options: ['Yes – will bring to the ceremony', 'Already married in court', 'No – Islamic nikah only', 'Not yet – need guidance']
          }]
        },
        {
          section: 'Civil marriage',
          when: hasLicense,
          title: 'Tell us about the license.',
          hint: 'Skip anything you don’t have with you — the office can fill it in later.',
          fields: [
            { id: 'license_number', label: 'License / court certificate no.', type: 'text', w: 'half' },
            { id: 'license_date', label: 'Date issued', type: 'date', w: 'half', past: true },
            { id: 'license_county', label: 'Issued by county of', type: 'text', w: 'half', cap: 'words', placeholder: 'e.g. Cook' },
            { id: 'license_state', label: 'State', type: 'text', w: 'quarter', value: 'IL', cap: 'characters' },
            { id: 'court_date', label: 'Court marriage date', type: 'date', w: 'quarter', past: true }
          ]
        },
        {
          section: 'Counseling',
          title: 'Would you like pre-marital counseling with an MCC imam?',
          hint: 'MCC strongly encourages it for every couple.',
          fields: [{ id: 'counseling', label: 'Pre-marital counseling', type: 'choice', required: true, options: ['Yes, please schedule', 'No, not at this time', 'Already completed'] }]
        },
        {
          section: 'Notes',
          title: 'Anything else we should know?',
          optional: true,
          fields: [{ id: 'notes', label: 'Notes or questions (optional)', type: 'textarea' }]
        },
        {
          type: 'agree',
          section: 'Agreement',
          title: 'MCC Nikah Policy',
          points: [
            'Both parties are of legal age and enter the nikah freely, without coercion.',
            'The wali (guardian) of the bride must be present at the ceremony.',
            'Two adult Muslim witnesses must be present.',
            'The mahr must be agreed upon and stated at the ceremony.',
            'MCC may decline to officiate if Islamic requirements are not met.',
            'A nikah fee may apply; staff will discuss it with you.',
            'This form does not confirm your date. MCC staff will confirm it.'
          ],
          checks: [
            { id: 'agree_policy', label: 'I have read and agree to MCC’s Nikah Policy.', required: true },
            { id: 'agree_requirements', label: 'I confirm the wali, witnesses and mahr requirements will be fulfilled at the ceremony.', required: true }
          ]
        }
      ],
      minSignatures: 1,
      signatures: [
        { id: 'sig_groom', role: 'Groom', name: (d) => full(d, 'groom_first', 'groom_last') },
        { id: 'sig_bride', role: 'Bride', name: (d) => full(d, 'bride_first', 'bride_last') },
        { id: 'sig_wali', role: 'Wali', name: (d) => full(d, 'wali_first', 'wali_last') },
        { id: 'sig_w1', role: 'Witness 1', name: (d) => d.witness1_name },
        { id: 'sig_w2', role: 'Witness 2', name: (d) => d.witness2_name }
      ],
      office: ['MCC Nikah Certificate No.', 'Officiant (Imam)', 'Ceremony date – Hijri', 'Ceremony date – Gregorian', 'Fee received', 'Processed by'],
      applicant: (d) => `${full(d, 'groom_first', 'groom_last')} & ${full(d, 'bride_first', 'bride_last')}`,
      firstName: (d) => d.groom_first
    },

    /* ═════════════ SHAHADA ═════════════ */
    {
      id: 'shahada',
      code: 'SH',
      icon: 'crescent',
      title: 'Shahada',
      tagline: 'Declaration of faith',
      minutes: 3,
      pdfTitle: 'Shahada — Declaration of Faith',
      intro: {
        lead: 'Welcome home. A few details so we can record your shahada and stay in touch.',
        need: ['Your name and contact details', 'Two witnesses, if they are with you today']
      },
      steps: [
        {
          section: 'About you',
          title: 'What is your name?',
          fields: [
            { id: 'first', label: 'Legal first name', type: 'text', required: true, w: 'half', cap: 'words' },
            { id: 'last', label: 'Legal last name', type: 'text', required: true, w: 'half', cap: 'words' },
            { id: 'muslim_name', label: 'Chosen Muslim name (optional)', type: 'text', cap: 'words' }
          ]
        },
        {
          section: 'About you',
          title: 'A little more about you.',
          fields: [
            { id: 'dob', label: 'Date of birth', type: 'date', required: true, w: 'half', past: true },
            { id: 'gender', label: 'Gender', type: 'select', required: true, w: 'half', options: ['Male', 'Female'] },
            { id: 'previous_faith', label: 'Previous faith background (optional)', type: 'text', cap: 'words' }
          ]
        },
        {
          section: 'Contact',
          title: 'How can we reach you?',
          fields: [
            { id: 'phone', label: 'Mobile phone', type: 'tel', required: true },
            { id: 'email', label: 'Email', type: 'email' }
          ]
        },
        {
          section: 'Contact',
          title: 'What is your home address?',
          fields: [
            { id: 'street', label: 'Street address', type: 'text', required: true, cap: 'words' },
            { id: 'city', label: 'City', type: 'text', required: true, w: 'half', cap: 'words' },
            { id: 'state', label: 'State', type: 'text', required: true, w: 'quarter', value: 'IL', cap: 'characters' },
            { id: 'zip', label: 'ZIP', type: 'text', required: true, w: 'quarter', numeric: true }
          ]
        },
        {
          section: 'Shahada',
          title: 'When is your shahada?',
          fields: [
            { id: 'shahada_date', label: 'Date of shahada', type: 'date', required: true, today: true },
            { id: 'witness1_name', label: 'Witness 1 — full name (optional)', type: 'text', w: 'half', cap: 'words' },
            { id: 'witness2_name', label: 'Witness 2 — full name (optional)', type: 'text', w: 'half', cap: 'words' }
          ]
        },
        {
          section: 'Support',
          title: 'How can we support you?',
          hint: 'Choose as many as you like.',
          optional: true,
          fields: [{
            id: 'support', label: 'Support requested', type: 'multi',
            options: ['A Shahada certificate', 'New Muslim classes', 'A mentor to learn with', 'Learning the prayer & Qur’an', 'Updates on community events']
          }]
        },
        {
          section: 'Support',
          title: 'May we add you to the MCC Shahada Directory?',
          hint: 'The directory is kept by the Da’wah Committee so the community can welcome and support you.',
          fields: [{ id: 'directory_consent', label: 'Include in Shahada Directory', type: 'choice', required: true, options: ['Yes, include me', 'No, keep my details private'] }]
        },
        {
          type: 'agree',
          section: 'Declaration',
          title: 'Your declaration',
          quote: {
            text: 'Ash-hadu an la ilaha illa Allah, wa ash-hadu anna Muhammadan rasulu Allah.',
            meaning: 'I bear witness that there is no god but Allah, and I bear witness that Muhammad is His messenger.'
          },
          points: [],
          checks: [{ id: 'agree_free_will', label: 'I make this declaration freely, of my own will and without coercion.', required: true }]
        }
      ],
      minSignatures: 1,
      signatures: [
        { id: 'sig_self', role: 'Declarant', name: (d) => full(d, 'first', 'last'), required: true, prompt: (d) => (d.first ? `${d.first}, please sign.` : 'Please sign.') },
        { id: 'sig_w1', role: 'Witness 1', name: (d) => d.witness1_name },
        { id: 'sig_w2', role: 'Witness 2', name: (d) => d.witness2_name }
      ],
      office: ['Imam / officiant', 'Certificate issued (date)', 'Follow-up assigned to', 'Processed by'],
      applicant: (d) => full(d, 'first', 'last'),
      firstName: (d) => d.first
    },

    /* ═════════════ HALL / ROOM ═════════════ */
    {
      id: 'hall',
      code: 'HR',
      icon: 'hall',
      title: 'Hall & Room Reservation',
      tagline: 'Weddings, banquets, classes, gatherings',
      minutes: 4,
      pdfTitle: 'Hall & Room Reservation Request',
      intro: {
        lead: 'Tell us about your event and our team will confirm availability within 1–2 business days.',
        need: ['Your event date and times', 'An estimate of how many guests', 'Your contact details']
      },
      steps: [
        {
          section: 'Venue',
          title: 'Which venue would you like?',
          fields: [{
            id: 'hall_location', label: 'Venue', type: 'choice', required: true,
            options: [
              { value: VENUES[0].value, label: VENUES[0].label, desc: '4380 N. Elston Ave, Chicago · up to 500 guests' },
              { value: 'MEC – Morton Grove, IL', label: VENUES[1].label, desc: '8601 Menard Ave, Morton Grove · up to 200 guests' }
            ]
          }]
        },
        {
          section: 'Event',
          title: 'What kind of event is it?',
          fields: [{
            id: 'event_type', label: 'Event type', type: 'choice', required: true, columns: 2,
            options: ['Wedding / Nikah Reception', 'Banquet / Dinner', 'Seminar / Workshop', 'Community Gathering', 'Aqiqah / Baby Shower', 'Birthday / Celebration', 'Corporate Event', 'Fundraiser', 'Other']
          }]
        },
        {
          section: 'Event',
          title: 'When is your event?',
          fields: [
            { id: 'event_name', label: 'Event name (optional)', type: 'text', placeholder: 'e.g. Khan–Ahmed Wedding Reception', cap: 'words' },
            { id: 'event_date', label: 'Event date', type: 'date', required: true, w: 'half' },
            { id: 'expected_guests', label: 'Expected guests', type: 'number', required: true, w: 'half', min: 1, max: 600 },
            { id: 'start_time', label: 'Start time', type: 'time', required: true, w: 'half' },
            { id: 'end_time', label: 'End time', type: 'time', required: true, w: 'half' }
          ]
        },
        {
          section: 'Contact',
          title: 'Who should we contact?',
          fields: [
            { id: 'first_name', label: 'First name', type: 'text', required: true, w: 'half', cap: 'words' },
            { id: 'last_name', label: 'Last name', type: 'text', required: true, w: 'half', cap: 'words' },
            { id: 'phone', label: 'Mobile phone', type: 'tel', required: true, w: 'half' },
            { id: 'email', label: 'Email', type: 'email', required: true, w: 'half' },
            { id: 'organization', label: 'Organization / group (optional)', type: 'text', cap: 'words' }
          ]
        },
        {
          section: 'Requirements',
          title: 'What will you need?',
          fields: [
            { id: 'food_served', label: 'Will food be served?', type: 'choice', required: true, inline: true, options: ['Yes', 'No', 'Light refreshments'] },
            { id: 'kitchen_needed', label: 'Kitchen access?', type: 'choice', required: true, inline: true, options: YESNO },
            { id: 'av_needed', label: 'AV / projector?', type: 'choice', required: true, inline: true, options: YESNO },
            { id: 'prayer_space', label: 'Prayer space access?', type: 'choice', required: true, inline: true, options: YESNO }
          ]
        },
        {
          section: 'Notes',
          title: 'Any special requests?',
          optional: true,
          fields: [{ id: 'special_requests', label: 'Setup, accessibility or other details (optional)', type: 'textarea' }]
        },
        {
          type: 'agree',
          section: 'Agreement',
          title: 'Hall Use Policy',
          points: [
            'Alcohol and all intoxicants are strictly prohibited on MCC/MEC premises.',
            'Music must remain appropriate and comply with Islamic guidelines.',
            'The hall must be left clean. A cleaning deposit may be required.',
            'A reservation is not confirmed until you receive written confirmation from MCC staff.',
            'Cancellations must be made at least 14 days in advance for a deposit refund.',
            'MCC may decline any booking that conflicts with its values.'
          ],
          checks: [
            { id: 'agree_policy', label: 'I have read and agree to the MCC Hall Use Policy.', required: true },
            { id: 'agree_alcohol', label: 'I confirm no alcohol or prohibited items will be brought onto the premises.', required: true },
            { id: 'agree_deposit', label: 'I understand a security deposit may be required to confirm the booking.', required: true }
          ]
        }
      ],
      minSignatures: 1,
      signatures: [{ id: 'sig_applicant', role: 'Applicant', name: (d) => full(d, 'first_name', 'last_name'), required: true, prompt: (d) => (d.first_name ? `${d.first_name}, please sign.` : 'Please sign.') }],
      office: ['Room / hall assigned', 'Rental fee', 'Deposit received', 'Approved by', 'Date confirmed'],
      applicant: (d) => full(d, 'first_name', 'last_name'),
      firstName: (d) => d.first_name
    }
  ];
})();
