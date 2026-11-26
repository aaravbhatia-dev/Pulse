import type { SubjectCode } from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Cambridge IGCSE syllabus trees (chapters → sub-topics), following the
// current Cambridge syllabus numbering:
//   0580 Mathematics (2025–2027)          0607 International Mathematics (2025–2027)
//   0625 Physics (2023–2025 onward)       0620 Chemistry (2023–2025 onward)
//   0610 Biology (2023–2025 onward)       0417 ICT (2026–2028)
//   0450 Business Studies (2026)          0500 First Language English (2024+)
//   0520 French (2025–2027)               0530 Spanish (2025–2027)
// English 0500 is skills-based; its "chapters" mirror the assessed skills.
// French and Spanish share Cambridge's five prescribed topic areas (A–E).
// ICT topics without numbered sub-topics (3, 12, 14, 16, 17, 19) are one topic each.
// ─────────────────────────────────────────────────────────────────────────────

export interface Topic {
  id: string;
  number: string;
  title: string;
  subject: SubjectCode;
  chapterId: string;
}

export interface Chapter {
  id: string;
  number: string;
  title: string;
  subject: SubjectCode;
  topics: Topic[];
}

export interface PaperTemplate {
  code: string;
  name: string;
  minutes: number;
  tier: 'core' | 'extended' | 'all';
}

export interface SubjectMeta {
  code: SubjectCode;
  name: string;
  short: string;
  color: string;
  papers: PaperTemplate[];
}

export const SUBJECT_CODES: SubjectCode[] = ['0580', '0607', '0625', '0620', '0610', '0417', '0450', '0500', '0520', '0530'];

const sciencePapers = (code: string): PaperTemplate[] => [
  { code: `${code}/12`, name: 'Paper 1 · Multiple Choice (Core)', minutes: 45, tier: 'core' },
  { code: `${code}/22`, name: 'Paper 2 · Multiple Choice (Extended)', minutes: 45, tier: 'extended' },
  { code: `${code}/32`, name: 'Paper 3 · Theory (Core)', minutes: 75, tier: 'core' },
  { code: `${code}/42`, name: 'Paper 4 · Theory (Extended)', minutes: 75, tier: 'extended' },
  { code: `${code}/62`, name: 'Paper 6 · Alternative to Practical', minutes: 60, tier: 'all' },
];

export const SUBJECTS: Record<SubjectCode, SubjectMeta> = {
  '0580': {
    code: '0580',
    name: 'Mathematics',
    short: 'Maths',
    color: '#818CF8',
    papers: [
      { code: '0580/12', name: 'Paper 1 · Non-calculator (Core)', minutes: 90, tier: 'core' },
      { code: '0580/22', name: 'Paper 2 · Non-calculator (Extended)', minutes: 120, tier: 'extended' },
      { code: '0580/32', name: 'Paper 3 · Calculator (Core)', minutes: 90, tier: 'core' },
      { code: '0580/42', name: 'Paper 4 · Calculator (Extended)', minutes: 120, tier: 'extended' },
    ],
  },
  '0607': {
    code: '0607',
    name: 'International Mathematics',
    short: 'Intl Maths',
    color: '#2DD4BF',
    papers: [
      { code: '0607/12', name: 'Paper 1 · Non-calculator (Core)', minutes: 75, tier: 'core' },
      { code: '0607/22', name: 'Paper 2 · Non-calculator (Extended)', minutes: 90, tier: 'extended' },
      { code: '0607/32', name: 'Paper 3 · Calculator (Core)', minutes: 75, tier: 'core' },
      { code: '0607/42', name: 'Paper 4 · Calculator (Extended)', minutes: 90, tier: 'extended' },
      { code: '0607/52', name: 'Paper 5 · Investigation (Core)', minutes: 75, tier: 'core' },
      { code: '0607/62', name: 'Paper 6 · Investigation & Modelling (Extended)', minutes: 90, tier: 'extended' },
    ],
  },
  '0625': { code: '0625', name: 'Physics', short: 'Physics', color: '#38BDF8', papers: sciencePapers('0625') },
  '0620': { code: '0620', name: 'Chemistry', short: 'Chemistry', color: '#C084FC', papers: sciencePapers('0620') },
  '0610': { code: '0610', name: 'Biology', short: 'Biology', color: '#4ADE80', papers: sciencePapers('0610') },
  '0417': {
    code: '0417',
    name: 'Information & Communication Technology',
    short: 'ICT',
    color: '#A3E635',
    papers: [
      { code: '0417/12', name: 'Paper 1 · Theory', minutes: 90, tier: 'all' },
      { code: '0417/22', name: 'Paper 2 · Documents, Databases & Presentations', minutes: 135, tier: 'all' },
      { code: '0417/32', name: 'Paper 3 · Spreadsheets & Website Authoring', minutes: 135, tier: 'all' },
    ],
  },
  '0450': {
    code: '0450',
    name: 'Business Studies',
    short: 'Business',
    color: '#D946EF',
    papers: [
      { code: '0450/12', name: 'Paper 1 · Short Answer & Data Response', minutes: 90, tier: 'all' },
      { code: '0450/22', name: 'Paper 2 · Case Study', minutes: 90, tier: 'all' },
    ],
  },
  '0520': {
    code: '0520',
    name: 'French (Foreign Language)',
    short: 'French',
    color: '#FB7185',
    papers: [
      { code: '0520/12', name: 'Paper 1 · Listening', minutes: 50, tier: 'all' },
      { code: '0520/22', name: 'Paper 2 · Reading', minutes: 60, tier: 'all' },
      { code: '0520/03', name: 'Paper 3 · Speaking', minutes: 10, tier: 'all' },
      { code: '0520/42', name: 'Paper 4 · Writing', minutes: 60, tier: 'all' },
    ],
  },
  '0530': {
    code: '0530',
    name: 'Spanish (Foreign Language)',
    short: 'Spanish',
    color: '#FDE047',
    papers: [
      { code: '0530/12', name: 'Paper 1 · Listening', minutes: 50, tier: 'all' },
      { code: '0530/22', name: 'Paper 2 · Reading', minutes: 60, tier: 'all' },
      { code: '0530/03', name: 'Paper 3 · Speaking', minutes: 10, tier: 'all' },
      { code: '0530/42', name: 'Paper 4 · Writing', minutes: 60, tier: 'all' },
    ],
  },
  '0500': {
    code: '0500',
    name: 'First Language English',
    short: 'English',
    color: '#FDBA74',
    papers: [
      { code: '0500/12', name: 'Paper 1 · Reading', minutes: 120, tier: 'all' },
      { code: '0500/22', name: 'Paper 2 · Directed Writing & Composition', minutes: 120, tier: 'all' },
    ],
  },
};

type RawChapter = [number: string, title: string, topics: string[]];

const RAW: Record<SubjectCode, RawChapter[]> = {
  '0580': [
    ['1', 'Number', [
      '1.1|Types of number', '1.2|Sets', '1.3|Powers and roots', '1.4|Fractions, decimals and percentages',
      '1.5|Ordering', '1.6|The four operations', '1.7|Indices I', '1.8|Standard form', '1.9|Estimation',
      '1.10|Limits of accuracy', '1.11|Ratio and proportion', '1.12|Rates', '1.13|Percentages',
      '1.14|Using a calculator', '1.15|Time', '1.16|Money', '1.17|Exponential growth and decay', '1.18|Surds',
    ]],
    ['2', 'Algebra and graphs', [
      '2.1|Introduction to algebra', '2.2|Algebraic manipulation', '2.3|Algebraic fractions', '2.4|Indices II',
      '2.5|Equations', '2.6|Inequalities', '2.7|Sequences', '2.8|Proportion', '2.9|Graphs in practical situations',
      '2.10|Graphs of functions', '2.11|Sketching curves', '2.12|Differentiation', '2.13|Functions',
    ]],
    ['3', 'Coordinate geometry', [
      '3.1|Coordinates', '3.2|Drawing linear graphs', '3.3|Gradient of linear graphs', '3.4|Length and midpoint',
      '3.5|Equations of linear graphs', '3.6|Parallel lines', '3.7|Perpendicular lines',
    ]],
    ['4', 'Geometry', [
      '4.1|Geometrical terms', '4.2|Geometrical constructions', '4.3|Scale drawings', '4.4|Similarity',
      '4.5|Symmetry', '4.6|Angles', '4.7|Circle theorems I', '4.8|Circle theorems II',
    ]],
    ['5', 'Mensuration', [
      '5.1|Units of measure', '5.2|Area and perimeter', '5.3|Circles, arcs and sectors',
      '5.4|Surface area and volume', '5.5|Compound shapes and parts of shapes',
    ]],
    ['6', 'Trigonometry', [
      "6.1|Pythagoras' theorem", '6.2|Right-angled triangles', '6.3|Exact trigonometric values',
      '6.4|Trigonometric functions', '6.5|Non-right-angled triangles', "6.6|Pythagoras' theorem and trigonometry in 3D",
    ]],
    ['7', 'Transformations and vectors', [
      '7.1|Transformations', '7.2|Vectors in two dimensions', '7.3|Magnitude of a vector', '7.4|Vector geometry',
    ]],
    ['8', 'Probability', [
      '8.1|Introduction to probability', '8.2|Relative and expected frequencies',
      '8.3|Probability of combined events', '8.4|Conditional probability',
    ]],
    ['9', 'Statistics', [
      '9.1|Classifying statistical data', '9.2|Interpreting statistical data', '9.3|Averages and range',
      '9.4|Statistical charts and diagrams', '9.5|Scatter diagrams', '9.6|Cumulative frequency diagrams', '9.7|Histograms',
    ]],
  ],
  '0607': [
    ['1', 'Number', [
      '1.1|Types of number', '1.2|Sets', '1.3|Powers and roots', '1.4|Fractions, decimals and percentages',
      '1.5|Ordering', '1.6|The four operations', '1.7|Indices I', '1.8|Standard form', '1.9|Estimation',
      '1.10|Ratio and proportion', '1.11|Rates', '1.12|Percentages', '1.13|Using a calculator', '1.14|Time',
      '1.15|Money', '1.16|Exponential growth and decay', '1.17|Surds',
    ]],
    ['2', 'Algebra', [
      '2.1|Introduction to algebra', '2.2|Algebraic manipulation', '2.3|Algebraic fractions', '2.4|Indices II',
      '2.5|Equations', '2.6|Inequalities', '2.7|Sequences', '2.8|Proportion',
    ]],
    ['3', 'Functions', [
      '3.1|Graphs of functions', '3.2|Sketching graphs on a calculator', '3.3|Functions',
      '3.4|Finding a quadratic function using given information', '3.5|Asymptotes',
      '3.6|Transforming graphs of functions', '3.7|The logarithmic function',
    ]],
    ['4', 'Coordinate geometry', [
      '4.1|Coordinates', '4.2|Gradient of linear graphs', '4.3|Length and midpoint', '4.4|Equations of linear graphs',
      '4.5|Parallel lines', '4.6|Perpendicular lines',
    ]],
    ['5', 'Geometry', [
      '5.1|Geometrical terms', '5.2|Angle measurement in degrees', '5.3|Similarity', '5.4|Symmetry', '5.5|Angles',
      '5.6|Circle theorems I', '5.7|Circle theorems II',
    ]],
    ['6', 'Mensuration', [
      '6.1|Units of measure', '6.2|Area and perimeter', '6.3|Circles, arcs and sectors',
      '6.4|Surface area and volume', '6.5|Compound shapes and parts of shapes',
    ]],
    ['7', 'Trigonometry', [
      "7.1|Pythagoras' theorem", '7.2|Right-angled triangles', '7.3|Exact trigonometric values',
      '7.4|Trigonometric functions', '7.5|Non-right-angled triangles', "7.6|Pythagoras' theorem and trigonometry in 3D",
    ]],
    ['8', 'Transformations and vectors', ['8.1|Transformations', '8.2|Vectors in two dimensions', '8.3|Magnitude of a vector']],
    ['9', 'Probability', [
      '9.1|Introduction to probability', '9.2|Relative and expected frequencies', '9.3|Probability of combined events',
    ]],
    ['10', 'Statistics', [
      '10.1|Classifying statistical data', '10.2|Interpreting statistical data', '10.3|Discrete and continuous data',
      '10.4|Averages and measures of spread', '10.5|Averages on a calculator', '10.6|Statistical charts and diagrams',
      '10.7|Scatter diagrams', '10.8|Cumulative frequency diagrams',
    ]],
  ],
  '0625': [
    ['1', 'Motion, forces and energy', [
      '1.1|Physical quantities and measurement techniques', '1.2|Motion', '1.3|Mass and weight', '1.4|Density',
      '1.5.1|Effects of forces', '1.5.2|Turning effect of forces', '1.5.3|Centre of gravity', '1.6|Momentum',
      '1.7.1|Energy', '1.7.2|Work', '1.7.3|Energy resources', '1.7.4|Power', '1.8|Pressure',
    ]],
    ['2', 'Thermal physics', [
      '2.1.1|States of matter', '2.1.2|Particle model', '2.1.3|Gases and the absolute scale of temperature',
      '2.2.1|Thermal expansion of solids, liquids and gases', '2.2.2|Specific heat capacity',
      '2.2.3|Melting, boiling and evaporation', '2.3.1|Conduction', '2.3.2|Convection', '2.3.3|Radiation',
      '2.3.4|Consequences of thermal energy transfer',
    ]],
    ['3', 'Waves', [
      '3.1|General properties of waves', '3.2.1|Reflection of light', '3.2.2|Refraction of light', '3.2.3|Thin lenses',
      '3.2.4|Dispersion of light', '3.3|Electromagnetic spectrum', '3.4|Sound',
    ]],
    ['4', 'Electricity and magnetism', [
      '4.1|Simple phenomena of magnetism', '4.2.1|Electric charge', '4.2.2|Electric current',
      '4.2.3|Electromotive force and potential difference', '4.2.4|Resistance', '4.2.5|Electrical energy and electrical power',
      '4.3.1|Circuit diagrams and circuit components', '4.3.2|Series and parallel circuits',
      '4.3.3|Action and use of circuit components', '4.4|Electrical safety', '4.5.1|Electromagnetic induction',
      '4.5.2|The a.c. generator', '4.5.3|Magnetic effect of a current', '4.5.4|Forces on a current-carrying conductor',
      '4.5.5|The d.c. motor', '4.5.6|The transformer',
    ]],
    ['5', 'Nuclear physics', [
      '5.1.1|The atom', '5.1.2|The nucleus', '5.2.1|Detection of radioactivity', '5.2.2|The three types of nuclear emission',
      '5.2.3|Radioactive decay', '5.2.4|Half-life', '5.2.5|Safety precautions',
    ]],
    ['6', 'Space physics', [
      '6.1.1|The Earth', '6.1.2|The Solar System', '6.2.1|The Sun as a star', '6.2.2|Stars', '6.2.3|The Universe',
    ]],
  ],
  '0620': [
    ['1', 'States of matter', ['1.1|Solids, liquids and gases', '1.2|Diffusion']],
    ['2', 'Atoms, elements and compounds', [
      '2.1|Elements, compounds and mixtures', '2.2|Atomic structure and the Periodic Table', '2.3|Isotopes',
      '2.4|Ions and ionic bonds', '2.5|Simple molecules and covalent bonds', '2.6|Giant covalent structures',
      '2.7|Metallic bonding',
    ]],
    ['3', 'Stoichiometry', ['3.1|Formulae', '3.2|Relative masses of atoms and molecules', '3.3|The mole and the Avogadro constant']],
    ['4', 'Electrochemistry', ['4.1|Electrolysis', '4.2|Hydrogen–oxygen fuel cells']],
    ['5', 'Chemical energetics', ['5.1|Exothermic and endothermic reactions']],
    ['6', 'Chemical reactions', [
      '6.1|Physical and chemical changes', '6.2|Rate of reaction', '6.3|Reversible reactions and equilibrium', '6.4|Redox',
    ]],
    ['7', 'Acids, bases and salts', [
      '7.1|The characteristic properties of acids and bases', '7.2|Oxides', '7.3|Preparation of salts',
    ]],
    ['8', 'The Periodic Table', [
      '8.1|Arrangement of elements', '8.2|Group I properties', '8.3|Group VII properties', '8.4|Transition elements',
      '8.5|Noble gases',
    ]],
    ['9', 'Metals', [
      '9.1|Properties of metals', '9.2|Uses of metals', '9.3|Alloys and their properties', '9.4|Reactivity series',
      '9.5|Corrosion of metals', '9.6|Extraction of metals',
    ]],
    ['10', 'Chemistry of the environment', ['10.1|Water', '10.2|Fertilisers', '10.3|Air quality and climate']],
    ['11', 'Organic chemistry', [
      '11.1|Formulae, functional groups and terminology', '11.2|Naming organic compounds', '11.3|Fuels', '11.4|Alkanes',
      '11.5|Alkenes', '11.6|Alcohols', '11.7|Carboxylic acids', '11.8|Polymers',
    ]],
    ['12', 'Experimental techniques and chemical analysis', [
      '12.1|Experimental design', '12.2|Acid–base titrations', '12.3|Chromatography', '12.4|Separation and purification',
      '12.5|Identification of ions and gases',
    ]],
  ],
  '0610': [
    ['1', 'Characteristics and classification of living organisms', [
      '1.1|Characteristics of living organisms', '1.2|Concept and uses of classification systems', '1.3|Features of organisms',
    ]],
    ['2', 'Organisation of the organism', ['2.1|Cell structure', '2.2|Size of specimens']],
    ['3', 'Movement into and out of cells', ['3.1|Diffusion', '3.2|Osmosis', '3.3|Active transport']],
    ['4', 'Biological molecules', ['4|Biological molecules']],
    ['5', 'Enzymes', ['5|Enzymes']],
    ['6', 'Plant nutrition', ['6.1|Photosynthesis', '6.2|Leaf structure']],
    ['7', 'Human nutrition', [
      '7.1|Diet', '7.2|Digestive system', '7.3|Physical digestion', '7.4|Chemical digestion', '7.5|Absorption',
    ]],
    ['8', 'Transport in plants', ['8.1|Xylem and phloem', '8.2|Water uptake', '8.3|Transpiration', '8.4|Translocation']],
    ['9', 'Transport in animals', ['9.1|Circulatory systems', '9.2|Heart', '9.3|Blood vessels', '9.4|Blood']],
    ['10', 'Diseases and immunity', ['10|Diseases and immunity']],
    ['11', 'Gas exchange in humans', ['11|Gas exchange in humans']],
    ['12', 'Respiration', ['12.1|Respiration', '12.2|Aerobic respiration', '12.3|Anaerobic respiration']],
    ['13', 'Excretion in humans', ['13|Excretion in humans']],
    ['14', 'Coordination and response', [
      '14.1|Coordination and nervous control', '14.2|Sense organs', '14.3|Hormones', '14.4|Homeostasis',
      '14.5|Tropic responses',
    ]],
    ['15', 'Drugs', ['15.1|Drugs', '15.2|Antibiotics']],
    ['16', 'Reproduction', [
      '16.1|Asexual reproduction', '16.2|Sexual reproduction', '16.3|Sexual reproduction in plants',
      '16.4|Sexual reproduction in humans', '16.5|Sex hormones in humans', '16.6|Sexually transmitted infections',
    ]],
    ['17', 'Inheritance', [
      '17.1|Chromosomes, genes and proteins', '17.2|Mitosis', '17.3|Meiosis', '17.4|Monohybrid inheritance',
    ]],
    ['18', 'Variation and selection', ['18.1|Variation', '18.2|Adaptive features', '18.3|Selection']],
    ['19', 'Organisms and their environment', [
      '19.1|Energy flow', '19.2|Food chains and food webs', '19.3|Nutrient cycles', '19.4|Populations',
    ]],
    ['20', 'Human influences on ecosystems', [
      '20.1|Food supply', '20.2|Habitat destruction', '20.3|Pollution', '20.4|Conservation',
    ]],
    ['21', 'Biotechnology and genetic modification', [
      '21.1|Biotechnology and genetic modification', '21.2|Biotechnology', '21.3|Genetic modification',
    ]],
  ],
  '0417': [
    ['1', 'Types and components of computer systems', [
      '1.1|Hardware and software', '1.2|The main components of computer systems', '1.3|Operating systems',
      '1.4|Types of computer', '1.5|Emerging technologies',
    ]],
    ['2', 'Input and output devices', [
      '2.1|Input devices and their uses', '2.2|Direct data entry and associated devices', '2.3|Output devices and their uses',
    ]],
    ['3', 'Storage devices and media', ['3|Storage devices and media']],
    ['4', 'Networks and the effects of using them', ['4.1|Networks', '4.2|Network issues and communication']],
    ['5', 'The effects of using IT', [
      '5.1|Microprocessor-controlled devices', '5.2|Health problems from prolonged use of IT equipment',
    ]],
    ['6', 'ICT applications', [
      '6.1|Communication', '6.2|Modelling applications', '6.3|Computer controlled systems', '6.4|School management systems',
      '6.5|Booking systems', '6.6|Banking applications', '6.7|Computers in medicine', '6.8|Expert systems',
      '6.9|Computers in the retail industry', '6.10|Recognition systems', '6.11|Satellite systems',
    ]],
    ['7', 'The systems life cycle', [
      '7.1|Analysis', '7.2|Design', '7.3|Development and testing', '7.4|Implementation', '7.5|Documentation', '7.6|Evaluation',
    ]],
    ['8', 'Safety and security', ['8.1|Physical safety', '8.2|eSafety', '8.3|Security of data']],
    ['9', 'Audience', ['9.1|Audience appreciation', '9.2|Copyright']],
    ['10', 'Communication', ['10.1|Communication with other ICT users using email', '10.2|Effective use of the internet']],
    ['11', 'File management', ['11.1|Manage files effectively', '11.2|Reduce file sizes for storage or transmission']],
    ['12', 'Images', ['12|Images']],
    ['13', 'Layout', ['13.1|Create or edit a document', '13.2|Tables', '13.3|Headers and footers']],
    ['14', 'Styles', ['14|Styles']],
    ['15', 'Proofing', ['15.1|Software tools', '15.2|Proofing techniques']],
    ['16', 'Graphs and charts', ['16|Graphs and charts']],
    ['17', 'Document production', ['17|Document production']],
    ['18', 'Databases', ['18.1|Create a database structure', '18.2|Manipulate data', '18.3|Present data']],
    ['19', 'Presentations', ['19|Presentations']],
    ['20', 'Spreadsheets', ['20.1|Create a data model', '20.2|Manipulate data', '20.3|Present data']],
    ['21', 'Website authoring', ['21.1|Web development layers', '21.2|Create a web page', '21.3|Use stylesheets']],
  ],
  '0450': [
    ['1', 'Understanding business activity', [
      '1.1|Business activity', '1.2|Classification of businesses', '1.3|Enterprise, business growth and size',
      '1.4|Types of business organisation', '1.5|Business objectives and stakeholder objectives',
    ]],
    ['2', 'People in business', [
      '2.1|Motivating employees', '2.2|Organisation and management',
      '2.3|Recruitment, selection and training of employees', '2.4|Internal and external communication',
    ]],
    ['3', 'Marketing', [
      '3.1|Marketing, competition and the customer', '3.2|Market research', '3.3|Marketing mix', '3.4|Marketing strategy',
    ]],
    ['4', 'Operations management', [
      '4.1|Production of goods and services', '4.2|Costs, scale of production and break-even analysis',
      '4.3|Achieving quality production', '4.4|Location decisions',
    ]],
    ['5', 'Financial information and decisions', [
      '5.1|Business finance: needs and sources', '5.2|Cash-flow forecasting and working capital',
      '5.3|Income statements', '5.4|Statement of financial position', '5.5|Analysis of accounts',
    ]],
    ['6', 'External influences on business activity', [
      '6.1|Economic issues', '6.2|Environmental and ethical issues', '6.3|Business and the international economy',
    ]],
  ],
  '0520': [
    ['A', 'Everyday activities', [
      'A.1|Time expressions', 'A.2|Food and drink', 'A.3|The human body and health', 'A.4|Travel and transport',
    ]],
    ['B', 'Personal and social life', [
      'B.1|Self, family and friends', 'B.2|In the home', 'B.3|Colours', 'B.4|Clothes and accessories', 'B.5|Leisure time',
    ]],
    ['C', 'The world around us', [
      'C.1|People and places', 'C.2|The natural world, environment, climate and weather',
      'C.3|Communications and technology', 'C.4|The built environment', 'C.5|Measurements', 'C.6|Materials',
    ]],
    ['D', 'The world of work', ['D.1|Education', 'D.2|Work']],
    ['E', 'The international world', [
      'E.1|Countries, nationalities and languages', 'E.2|Culture, customs, faiths and celebrations',
    ]],
  ],
  '0530': [
    ['A', 'Everyday activities', [
      'A.1|Time expressions', 'A.2|Food and drink', 'A.3|The human body and health', 'A.4|Travel and transport',
    ]],
    ['B', 'Personal and social life', [
      'B.1|Self, family and friends', 'B.2|In the home', 'B.3|Colours', 'B.4|Clothes and accessories', 'B.5|Leisure time',
    ]],
    ['C', 'The world around us', [
      'C.1|People and places', 'C.2|The natural world, environment, climate and weather',
      'C.3|Communications and technology', 'C.4|The built environment', 'C.5|Measurements', 'C.6|Materials',
    ]],
    ['D', 'The world of work', ['D.1|Education', 'D.2|Work']],
    ['E', 'The international world', [
      'E.1|Countries, nationalities and languages', 'E.2|Culture, customs, faiths and celebrations',
    ]],
  ],
  '0500': [
    ['1', 'Reading for meaning', [
      '1.1|Explicit meaning and retrieval', '1.2|Implicit meaning and inference', '1.3|Selecting for a specific purpose',
      '1.4|Vocabulary in context',
    ]],
    ['2', 'Summary writing', ['2.1|Identifying relevant points', '2.2|Concision and own words', '2.3|Organising a summary']],
    ['3', "Writer's effect", [
      '3.1|Selecting powerful language', '3.2|Explaining connotations', '3.3|Imagery and figurative language',
      '3.4|Structuring a language analysis',
    ]],
    ['4', 'Extended response to reading', [
      '4.1|Adopting a voice and form', '4.2|Developing inferred ideas', '4.3|Audience and register',
    ]],
    ['5', 'Directed writing', [
      '5.1|Evaluating arguments in texts', '5.2|Argumentative and discursive writing', '5.3|Persuasive techniques',
      '5.4|Letter, speech and article conventions',
    ]],
    ['6', 'Composition', [
      '6.1|Descriptive writing', '6.2|Narrative writing', '6.3|Structure and paragraphing',
      '6.4|Sentence variety and punctuation', '6.5|Ambitious vocabulary and accuracy',
    ]],
  ],
};

function build(): { chapters: Record<SubjectCode, Chapter[]>; topics: Record<string, Topic> } {
  const chapters = {} as Record<SubjectCode, Chapter[]>;
  const topics: Record<string, Topic> = {};
  for (const subject of SUBJECT_CODES) {
    chapters[subject] = RAW[subject].map(([number, title, rawTopics]) => {
      const chapterId = `${subject}-c${number}`;
      const chapterTopics = rawTopics.map((entry) => {
        const [topicNumber, topicTitle] = entry.split('|');
        const topic: Topic = { id: `${subject}-${topicNumber}`, number: topicNumber, title: topicTitle, subject, chapterId };
        topics[topic.id] = topic;
        return topic;
      });
      return { id: chapterId, number, title, subject, topics: chapterTopics };
    });
  }
  return { chapters, topics };
}

const BUILT = build();

export const CHAPTERS: Record<SubjectCode, Chapter[]> = BUILT.chapters;
export const TOPICS: Record<string, Topic> = BUILT.topics;

export function getTopic(topicId: string | null | undefined): Topic | null {
  if (!topicId) return null;
  return TOPICS[topicId] ?? null;
}

export function getChapter(chapterId: string): Chapter | null {
  const subject = chapterId.split('-')[0] as SubjectCode;
  return CHAPTERS[subject]?.find((chapter) => chapter.id === chapterId) ?? null;
}

export function subjectTopics(subject: SubjectCode): Topic[] {
  return CHAPTERS[subject].flatMap((chapter) => chapter.topics);
}

export function topicLabel(topicId: string | null | undefined): string {
  const topic = getTopic(topicId);
  return topic ? `${topic.number} ${topic.title}` : 'Mixed topics';
}

export function subjectLabel(subject: SubjectCode): string {
  const meta = SUBJECTS[subject];
  return `${meta.short} ${meta.code}`;
}

export function isSubjectCode(value: unknown): value is SubjectCode {
  return typeof value === 'string' && (SUBJECT_CODES as string[]).includes(value);
}
