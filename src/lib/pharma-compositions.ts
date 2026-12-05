export interface PharmaSaltEntry {
  salt: string;
  aliases: readonly string[];
  commonStrengths: readonly string[];
  category: string;
}

export interface SaltSuggestion {
  salt: string;
  category: string;
  commonStrengths: readonly string[];
  matchedAlias?: string;
  isCustom?: boolean;
}

/**
 * Curated Indian pharmacy active salt dictionary covering monotherapy, FDCs,
 * syrups/topicals/inhalers, modified-release (SR/ER/EC), vitamins/probiotics, and Ayurvedic/OTC.
 */
export const INDIAN_PHARMA_SALTS: readonly PharmaSaltEntry[] = [
  // Analgesics, Antipyretics & NSAIDs
  { salt: "Paracetamol", aliases: ["pcm", "acetaminophen", "dolo", "crocin", "calpol"], commonStrengths: ["500mg", "650mg", "250mg/5ml", "125mg/5ml", "100mg/ml"], category: "Analgesic & Antipyretic" },
  { salt: "Aceclofenac", aliases: ["aceclo", "hifenac", "zerodol"], commonStrengths: ["100mg", "200mg SR"], category: "Analgesic & NSAID" },
  { salt: "Diclofenac Sodium", aliases: ["diclo", "voveran"], commonStrengths: ["50mg", "75mg", "100mg SR", "1% w/w"], category: "Analgesic & NSAID" },
  { salt: "Diclofenac Diethylamine", aliases: ["diclo gel", "volini", "omnigel"], commonStrengths: ["1.16% w/w", "2.32% w/w"], category: "Topical NSAID" },
  { salt: "Ibuprofen", aliases: ["brufen", "ibugesic"], commonStrengths: ["200mg", "400mg", "600mg", "100mg/5ml"], category: "Analgesic & NSAID" },
  { salt: "Nimesulide", aliases: ["nise", "nimulid"], commonStrengths: ["100mg"], category: "Analgesic & NSAID" },
  { salt: "Ketorolac", aliases: ["ketorol"], commonStrengths: ["10mg DT", "30mg/ml"], category: "Analgesic & NSAID" },
  { salt: "Mefenamic Acid", aliases: ["meftal"], commonStrengths: ["250mg", "500mg", "100mg/5ml"], category: "Analgesic & NSAID" },
  { salt: "Naproxen", aliases: ["naprosyn"], commonStrengths: ["250mg", "500mg"], category: "Analgesic & NSAID" },
  { salt: "Etoricoxib", aliases: ["nucoxia", "etoshine"], commonStrengths: ["60mg", "90mg", "120mg"], category: "Analgesic & NSAID" },
  { salt: "Tramadol", aliases: ["ultracet"], commonStrengths: ["37.5mg", "50mg", "100mg SR"], category: "Analgesic" },
  { salt: "Serratiopeptidase", aliases: ["serratio", "serratiopeptidase"], commonStrengths: ["10mg", "15mg"], category: "Anti-inflammatory Enzyme" },
  { salt: "Trypsin + Chymotrypsin", aliases: ["chymoral"], commonStrengths: ["100000 AU"], category: "Anti-inflammatory Enzyme" },
  { salt: "Thiocolchicoside", aliases: ["myoril", "thio"], commonStrengths: ["4mg", "8mg"], category: "Muscle Relaxant" },
  { salt: "Chlorzoxazone", aliases: ["mobizox"], commonStrengths: ["250mg", "500mg"], category: "Muscle Relaxant" },
  { salt: "Tizanidine", aliases: ["sirdalud"], commonStrengths: ["2mg", "4mg"], category: "Muscle Relaxant" },
  { salt: "Drotaverine", aliases: ["drotin"], commonStrengths: ["40mg", "80mg"], category: "Antispasmodic" },
  { salt: "Dicyclomine", aliases: ["meftal spas", "cyclopam"], commonStrengths: ["10mg", "20mg"], category: "Antispasmodic" },
  { salt: "Hyoscine Butylbromide", aliases: ["buscopan"], commonStrengths: ["10mg", "20mg/ml"], category: "Antispasmodic" },

  // Antibiotics & Antimicrobials
  { salt: "Amoxycillin", aliases: ["amoxicillin", "amox", "mox", "almox"], commonStrengths: ["250mg", "500mg", "125mg/5ml"], category: "Antibiotic" },
  { salt: "Clavulanic Acid", aliases: ["clavulanate", "clav", "augmentin", "clavam"], commonStrengths: ["125mg", "62.5mg", "28.5mg/5ml"], category: "Antibiotic (Beta-Lactamase Inhibitor)" },
  { salt: "Azithromycin", aliases: ["azithral", "azee", "azi"], commonStrengths: ["250mg", "500mg", "100mg/5ml", "200mg/5ml"], category: "Antibiotic" },
  { salt: "Cefixime", aliases: ["zifi", "taxim-o", "cefix"], commonStrengths: ["100mg", "200mg", "200mg DT", "50mg/5ml", "100mg/5ml"], category: "Antibiotic" },
  { salt: "Cefpodoxime Proxetil", aliases: ["cepodem", "monocef-o", "cefpodoxime"], commonStrengths: ["100mg", "200mg", "50mg/5ml"], category: "Antibiotic" },
  { salt: "Cefuroxime Axetil", aliases: ["ceftum", "cefuroxime"], commonStrengths: ["250mg", "500mg"], category: "Antibiotic" },
  { salt: "Ceftriaxone", aliases: ["monocef"], commonStrengths: ["250mg", "500mg", "1g", "2g"], category: "Antibiotic (Injectable)" },
  { salt: "Cefotaxime", aliases: ["taxim"], commonStrengths: ["250mg", "500mg", "1g"], category: "Antibiotic (Injectable)" },
  { salt: "Cephalexin", aliases: ["spex", "ceff"], commonStrengths: ["250mg", "500mg"], category: "Antibiotic" },
  { salt: "Ciprofloxacin", aliases: ["ciplox", "cipro"], commonStrengths: ["250mg", "500mg", "0.3% w/v"], category: "Antibiotic" },
  { salt: "Ofloxacin", aliases: ["zenflox", "oflox", "zanocin"], commonStrengths: ["200mg", "400mg", "50mg/5ml", "0.3% w/v"], category: "Antibiotic" },
  { salt: "Levofloxacin", aliases: ["levomac", "levoflox", "livo"], commonStrengths: ["250mg", "500mg", "750mg"], category: "Antibiotic" },
  { salt: "Moxifloxacin", aliases: ["moxif", "vigamox"], commonStrengths: ["400mg", "0.5% w/v"], category: "Antibiotic" },
  { salt: "Norfloxacin", aliases: ["norflox"], commonStrengths: ["400mg"], category: "Antibiotic" },
  { salt: "Ornidazole", aliases: ["orni"], commonStrengths: ["500mg"], category: "Antiprotozoal / Antibiotic" },
  { salt: "Metronidazole", aliases: ["flagyl", "metrogyl"], commonStrengths: ["200mg", "400mg", "1% w/w"], category: "Antiprotozoal / Antibiotic" },
  { salt: "Tinidazole", aliases: ["tiniba"], commonStrengths: ["500mg", "600mg"], category: "Antiprotozoal" },
  { salt: "Doxycycline", aliases: ["doxy", "doxt"], commonStrengths: ["100mg"], category: "Antibiotic" },
  { salt: "Linezolid", aliases: ["lizolid"], commonStrengths: ["600mg"], category: "Antibiotic" },
  { salt: "Nitrofurantoin", aliases: ["niftran", "martifur"], commonStrengths: ["100mg SR"], category: "Antibiotic (UTI)" },
  { salt: "Rifaximin", aliases: ["rifagut"], commonStrengths: ["200mg", "400mg", "550mg"], category: "Antibiotic" },
  { salt: "Piperacillin", aliases: ["piptaz"], commonStrengths: ["4g"], category: "Antibiotic (Injectable)" },
  { salt: "Tazobactam", aliases: ["tazo"], commonStrengths: ["0.5g", "125mg"], category: "Antibiotic (Beta-Lactamase Inhibitor)" },
  { salt: "Sulbactam", aliases: ["sulba"], commonStrengths: ["500mg"], category: "Antibiotic (Beta-Lactamase Inhibitor)" },
  { salt: "Meropenem", aliases: ["meronem"], commonStrengths: ["500mg", "1g"], category: "Antibiotic (Injectable)" },
  { salt: "Albendazole", aliases: ["zentel", "bendy"], commonStrengths: ["400mg", "200mg/5ml"], category: "Anthelmintic" },
  { salt: "Ivermectin", aliases: ["ivermectol"], commonStrengths: ["6mg", "12mg"], category: "Antiparasitic" },

  // Antifungals & Antivirals
  { salt: "Fluconazole", aliases: ["forcan", "fluka", "zocon"], commonStrengths: ["150mg", "200mg", "400mg"], category: "Antifungal" },
  { salt: "Itraconazole", aliases: ["canditral", "itrasys"], commonStrengths: ["100mg", "200mg"], category: "Antifungal" },
  { salt: "Terbinafine", aliases: ["tyza", "terbinaforce"], commonStrengths: ["250mg", "1% w/w"], category: "Antifungal" },
  { salt: "Clotrimazole", aliases: ["candid", "surfaz"], commonStrengths: ["1% w/w", "1% w/v"], category: "Antifungal" },
  { salt: "Ketoconazole", aliases: ["nizral", "ketocip"], commonStrengths: ["2% w/w", "200mg"], category: "Antifungal" },
  { salt: "Luliconazole", aliases: ["lulifin", "lulican"], commonStrengths: ["1% w/w"], category: "Antifungal" },
  { salt: "Acyclovir", aliases: ["aciclovir", "zovirax", "ocuvir"], commonStrengths: ["200mg", "400mg", "800mg", "5% w/w"], category: "Antiviral" },
  { salt: "Oseltamivir", aliases: ["fluvir", "tamiflu"], commonStrengths: ["75mg"], category: "Antiviral" },

  // Gastro, PPI & Antiemetics
  { salt: "Pantoprazole", aliases: ["pan", "pantocid", "pantodac"], commonStrengths: ["40mg", "40mg EC", "20mg"], category: "Gastrointestinal (PPI)" },
  { salt: "Rabeprazole", aliases: ["rabeloc", "razo", "cyra"], commonStrengths: ["20mg", "20mg EC"], category: "Gastrointestinal (PPI)" },
  { salt: "Omeprazole", aliases: ["omez", "omee"], commonStrengths: ["20mg", "40mg"], category: "Gastrointestinal (PPI)" },
  { salt: "Esomeprazole", aliases: ["nexpro", "esomez"], commonStrengths: ["20mg", "40mg"], category: "Gastrointestinal (PPI)" },
  { salt: "Domperidone", aliases: ["domstal", "dom"], commonStrengths: ["10mg", "30mg SR"], category: "Antiemetic / Prokinetic" },
  { salt: "Levosulpiride", aliases: ["lesuride"], commonStrengths: ["25mg", "75mg SR"], category: "Prokinetic" },
  { salt: "Itopride", aliases: ["ganaton"], commonStrengths: ["50mg", "150mg SR"], category: "Prokinetic" },
  { salt: "Ondansetron", aliases: ["emeset", "ondem", "vomikind"], commonStrengths: ["4mg", "4mg MD", "8mg", "2mg/5ml"], category: "Antiemetic" },
  { salt: "Ranitidine", aliases: ["rantac", "zinetac"], commonStrengths: ["150mg", "300mg"], category: "Gastrointestinal (H2 Blocker)" },
  { salt: "Famotidine", aliases: ["famocid"], commonStrengths: ["20mg", "40mg"], category: "Gastrointestinal (H2 Blocker)" },
  { salt: "Sucralfate", aliases: ["sucrafil"], commonStrengths: ["1g/10ml", "500mg/5ml"], category: "Gastrointestinal" },
  { salt: "Magaldrate", aliases: ["digene", "gelusil"], commonStrengths: ["400mg/5ml", "540mg/5ml"], category: "Antacid" },
  { salt: "Simethicone", aliases: ["dimethicone"], commonStrengths: ["20mg/5ml", "40mg", "80mg"], category: "Antiflatulent" },
  { salt: "Lactulose", aliases: ["duphalac", "looz"], commonStrengths: ["10g/15ml"], category: "Laxative" },
  { salt: "Bisacodyl", aliases: ["dulcoflex"], commonStrengths: ["5mg", "10mg"], category: "Laxative" },
  { salt: "Loperamide", aliases: ["eldoper", "roko"], commonStrengths: ["2mg"], category: "Antidiarrheal" },
  { salt: "Racecadotril", aliases: ["redotil"], commonStrengths: ["100mg", "10mg", "30mg"], category: "Antidiarrheal" },
  { salt: "Lactic Acid Bacillus", aliases: ["lactobacillus", "sporlac", "vizylac", "probiotic"], commonStrengths: ["60M spores", "120M spores"], category: "Probiotic" },
  { salt: "Saccharomyces Boulardii", aliases: ["econorm"], commonStrengths: ["250mg"], category: "Probiotic" },
  { salt: "Ursodeoxycholic Acid", aliases: ["udiliv", "udca"], commonStrengths: ["150mg", "300mg"], category: "Hepatoprotective" },

  // Cardiovascular, BP & Lipids
  { salt: "Telmisartan", aliases: ["telma", "telsartan", "telmikind"], commonStrengths: ["20mg", "40mg", "80mg"], category: "Cardiovascular & BP" },
  { salt: "Amlodipine", aliases: ["amlong", "amlokind", "stamlo"], commonStrengths: ["2.5mg", "5mg", "10mg"], category: "Cardiovascular & BP" },
  { salt: "Cilnidipine", aliases: ["cilacar", "cilaheart"], commonStrengths: ["5mg", "10mg", "20mg"], category: "Cardiovascular & BP" },
  { salt: "Olmesartan Medoxomil", aliases: ["olmezest", "olmesar"], commonStrengths: ["20mg", "40mg"], category: "Cardiovascular & BP" },
  { salt: "Losartan Potassium", aliases: ["losar", "repace"], commonStrengths: ["25mg", "50mg"], category: "Cardiovascular & BP" },
  { salt: "Hydrochlorothiazide", aliases: ["hctz"], commonStrengths: ["12.5mg", "25mg"], category: "Diuretic / BP" },
  { salt: "Chlorthalidone", aliases: ["ctd", "thalizide"], commonStrengths: ["6.25mg", "12.5mg"], category: "Diuretic / BP" },
  { salt: "Metoprolol Succinate", aliases: ["metolar", "starpress", "betaloc"], commonStrengths: ["25mg ER", "50mg ER", "100mg ER"], category: "Cardiovascular & BP" },
  { salt: "Bisoprolol", aliases: ["concor"], commonStrengths: ["2.5mg", "5mg"], category: "Cardiovascular & BP" },
  { salt: "Atenolol", aliases: ["aten", "betacard"], commonStrengths: ["25mg", "50mg"], category: "Cardiovascular & BP" },
  { salt: "Nebivolol", aliases: ["nebicard"], commonStrengths: ["2.5mg", "5mg"], category: "Cardiovascular & BP" },
  { salt: "Ramipril", aliases: ["cardace"], commonStrengths: ["2.5mg", "5mg", "10mg"], category: "Cardiovascular & BP" },
  { salt: "Enalapril", aliases: ["envas"], commonStrengths: ["2.5mg", "5mg", "10mg"], category: "Cardiovascular & BP" },
  { salt: "Furosemide", aliases: ["lasix"], commonStrengths: ["40mg", "20mg/2ml"], category: "Diuretic" },
  { salt: "Torsemide", aliases: ["dytor"], commonStrengths: ["5mg", "10mg", "20mg", "40mg"], category: "Diuretic" },
  { salt: "Spironolactone", aliases: ["aldactone"], commonStrengths: ["25mg", "50mg"], category: "Diuretic" },
  { salt: "Atorvastatin", aliases: ["atorva", "tonact", "storvas"], commonStrengths: ["10mg", "20mg", "40mg", "80mg"], category: "Lipid Lowering" },
  { salt: "Rosuvastatin", aliases: ["rosuvas", "rozavel", "crestor"], commonStrengths: ["5mg", "10mg", "20mg", "40mg"], category: "Lipid Lowering" },
  { salt: "Fenofibrate", aliases: ["lipicard", "fenolip"], commonStrengths: ["145mg", "160mg"], category: "Lipid Lowering" },
  { salt: "Aspirin", aliases: ["ecosprin", "acetylsalicylic acid"], commonStrengths: ["75mg", "150mg", "325mg"], category: "Antiplatelet" },
  { salt: "Clopidogrel", aliases: ["clopilet", "plavix", "deplatt"], commonStrengths: ["75mg"], category: "Antiplatelet" },
  { salt: "Ticagrelor", aliases: ["brilinta"], commonStrengths: ["60mg", "90mg"], category: "Antiplatelet" },
  { salt: "Rivaroxaban", aliases: ["xarelto"], commonStrengths: ["10mg", "15mg", "20mg"], category: "Anticoagulant" },
  { salt: "Apixaban", aliases: ["eliquis"], commonStrengths: ["2.5mg", "5mg"], category: "Anticoagulant" },

  // Antidiabetics
  { salt: "Metformin", aliases: ["glycomet", "glucophage"], commonStrengths: ["500mg", "500mg SR", "850mg", "1000mg SR"], category: "Antidiabetic" },
  { salt: "Glimepiride", aliases: ["amaryl", "glimisave"], commonStrengths: ["1mg", "2mg", "3mg", "4mg"], category: "Antidiabetic" },
  { salt: "Gliclazide", aliases: ["diamicron", "glizid"], commonStrengths: ["40mg", "60mg XR", "80mg"], category: "Antidiabetic" },
  { salt: "Sitagliptin", aliases: ["januvia", "istavel"], commonStrengths: ["50mg", "100mg"], category: "Antidiabetic" },
  { salt: "Vildagliptin", aliases: ["galvus", "jalra", "zita"], commonStrengths: ["50mg"], category: "Antidiabetic" },
  { salt: "Teneligliptin", aliases: ["tenepla", "tenglyn"], commonStrengths: ["20mg"], category: "Antidiabetic" },
  { salt: "Dapagliflozin", aliases: ["forxiga", "oxra", "dapavel"], commonStrengths: ["5mg", "10mg"], category: "Antidiabetic" },
  { salt: "Empagliflozin", aliases: ["jardiance"], commonStrengths: ["10mg", "25mg"], category: "Antidiabetic" },
  { salt: "Voglibose", aliases: ["volibo", "voglitor"], commonStrengths: ["0.2mg", "0.3mg"], category: "Antidiabetic" },
  { salt: "Pioglitazone", aliases: ["pioz"], commonStrengths: ["15mg", "30mg"], category: "Antidiabetic" },
  { salt: "Insulin Glargine", aliases: ["lantus", "basalog"], commonStrengths: ["100 IU/ml"], category: "Antidiabetic (Insulin)" },

  // Respiratory, Cough, Allergy & Asthma
  { salt: "Cetirizine", aliases: ["okacet", "alerid", "cetzine"], commonStrengths: ["10mg", "5mg/5ml"], category: "Antihistamine & Allergy" },
  { salt: "Levocetirizine", aliases: ["levocet", "1-al", "xyzal"], commonStrengths: ["5mg", "2.5mg/5ml"], category: "Antihistamine & Allergy" },
  { salt: "Fexofenadine", aliases: ["allegra"], commonStrengths: ["120mg", "180mg", "30mg/5ml"], category: "Antihistamine & Allergy" },
  { salt: "Loratadine", aliases: ["lorfast"], commonStrengths: ["10mg"], category: "Antihistamine & Allergy" },
  { salt: "Bilastine", aliases: ["bilasure"], commonStrengths: ["20mg"], category: "Antihistamine & Allergy" },
  { salt: "Montelukast", aliases: ["montair", "telekast"], commonStrengths: ["4mg", "5mg", "10mg"], category: "Respiratory & Asthma" },
  { salt: "Chlorpheniramine Maleate", aliases: ["cpm", "avil"], commonStrengths: ["2mg/5ml", "4mg"], category: "Antihistamine" },
  { salt: "Phenylephrine", aliases: ["nasivion", "sinarest"], commonStrengths: ["5mg", "10mg"], category: "Decongestant" },
  { salt: "Dextromethorphan", aliases: ["dxm", "grilinctus"], commonStrengths: ["10mg/5ml", "15mg/5ml"], category: "Cough Suppressant" },
  { salt: "Ambroxol", aliases: ["ambrolite", "mucolite"], commonStrengths: ["15mg/5ml", "30mg", "75mg SR"], category: "Mucolytic" },
  { salt: "Bromhexine", aliases: ["bisolvon"], commonStrengths: ["4mg/5ml", "8mg"], category: "Mucolytic" },
  { salt: "Guaifenesin", aliases: ["ascoril"], commonStrengths: ["50mg/5ml", "100mg/5ml"], category: "Expectorant" },
  { salt: "Terbutaline", aliases: ["bricanyl"], commonStrengths: ["1.25mg/5ml", "2.5mg"], category: "Bronchodilator" },
  { salt: "Salbutamol", aliases: ["asthalin", "albuterol"], commonStrengths: ["2mg", "4mg", "100mcg/puff"], category: "Bronchodilator" },
  { salt: "Levosalbutamol", aliases: ["levalbuterol", "levolin"], commonStrengths: ["0.5mg/5ml", "1mg", "50mcg/puff"], category: "Bronchodilator" },
  { salt: "Budesonide", aliases: ["budecort", "pulmicort"], commonStrengths: ["0.5mg/2ml", "100mcg/puff", "200mcg/puff"], category: "Respiratory Steroid" },
  { salt: "Formoterol", aliases: ["foracort"], commonStrengths: ["6mcg/puff"], category: "Bronchodilator" },
  { salt: "Fluticasone Propionate", aliases: ["flohale", "flixotide"], commonStrengths: ["50mcg/spray", "125mcg/puff", "250mcg/puff"], category: "Respiratory / Nasal Steroid" },
  { salt: "Acebrophylline", aliases: ["ab phylline"], commonStrengths: ["100mg", "200mg SR"], category: "Respiratory & Asthma" },
  { salt: "Doxofylline", aliases: ["doxolin"], commonStrengths: ["400mg"], category: "Bronchodilator" },
  { salt: "Acetylcysteine", aliases: ["mucomix", "nac"], commonStrengths: ["600mg"], category: "Mucolytic" },

  // Dermatology & Topical
  { salt: "Clobetasol Propionate", aliases: ["tenovate", "lobate"], commonStrengths: ["0.05% w/w"], category: "Topical Corticosteroid" },
  { salt: "Betamethasone", aliases: ["betnovate"], commonStrengths: ["0.05% w/w", "0.1% w/w", "0.5mg"], category: "Corticosteroid" },
  { salt: "Mometasone Furoate", aliases: ["momate", "elocon"], commonStrengths: ["0.1% w/w", "50mcg/spray"], category: "Corticosteroid" },
  { salt: "Mupirocin", aliases: ["t-bact", "mupimet"], commonStrengths: ["2% w/w"], category: "Topical Antibiotic" },
  { salt: "Fusidic Acid", aliases: ["fucidin"], commonStrengths: ["2% w/w"], category: "Topical Antibiotic" },
  { salt: "Neomycin", aliases: ["neosporin"], commonStrengths: ["0.5% w/w"], category: "Topical Antibiotic" },
  { salt: "Povidone Iodine", aliases: ["betadine"], commonStrengths: ["5% w/w", "10% w/v", "2% w/v"], category: "Antiseptic" },
  { salt: "Permethrin", aliases: ["permite"], commonStrengths: ["5% w/w", "1% w/v"], category: "Antiparasitic / Scabicide" },
  { salt: "Salicylic Acid", aliases: ["salicylix"], commonStrengths: ["2% w/w", "6% w/w"], category: "Dermatology" },

  // Neurology, CNS, Thyroid & Steroids
  { salt: "Levothyroxine", aliases: ["thyronorm", "eltroxin", "thyrox"], commonStrengths: ["12.5mcg", "25mcg", "50mcg", "75mcg", "100mcg"], category: "Thyroid Hormone" },
  { salt: "Pregabalin", aliases: ["pregalin", "lyrica", "maxgalin"], commonStrengths: ["75mg", "75mg SR", "150mg"], category: "Neurology & CNS" },
  { salt: "Gabapentin", aliases: ["gabantin"], commonStrengths: ["100mg", "300mg", "400mg"], category: "Neurology & CNS" },
  { salt: "Methylcobalamin", aliases: ["mecobalamin", "vit b12", "vitamin b12", "nurokind"], commonStrengths: ["500mcg", "1500mcg"], category: "Vitamin / Neuropathy" },
  { salt: "Alprazolam", aliases: ["alprax", "restyl"], commonStrengths: ["0.25mg", "0.5mg"], category: "Neurology & CNS (Sched H1)" },
  { salt: "Clonazepam", aliases: ["clonotril", "zapiz"], commonStrengths: ["0.25mg", "0.5mg", "1mg"], category: "Neurology & CNS (Sched H1)" },
  { salt: "Escitalopram", aliases: ["nexito", "cipralex"], commonStrengths: ["5mg", "10mg", "20mg"], category: "Neurology & CNS" },
  { salt: "Levetiracetam", aliases: ["levera", "levipil"], commonStrengths: ["250mg", "500mg", "750mg"], category: "Antiepileptic" },
  { salt: "Betahistine", aliases: ["vertin"], commonStrengths: ["8mg", "16mg", "24mg"], category: "Vertigo / CNS" },
  { salt: "Prednisolone", aliases: ["wysolone", "omnacortil"], commonStrengths: ["5mg", "10mg", "20mg", "5mg/5ml"], category: "Oral Corticosteroid" },
  { salt: "Deflazacort", aliases: ["defcort"], commonStrengths: ["6mg", "12mg", "24mg"], category: "Oral Corticosteroid" },
  { salt: "Methylprednisolone", aliases: ["medrol"], commonStrengths: ["4mg", "8mg", "16mg"], category: "Oral Corticosteroid" },

  // Vitamins, Minerals, Calcium & Iron
  { salt: "Cholecalciferol (Vitamin D3)", aliases: ["vit d3", "vitamin d3", "d3", "uprise d3", "calcirol"], commonStrengths: ["60000 IU", "1000 IU", "2000 IU", "400 IU/ml"], category: "Vitamins & Supplements" },
  { salt: "Calcium Carbonate", aliases: ["shelcal", "calcimax", "calcium"], commonStrengths: ["500mg", "1250mg"], category: "Minerals & Calcium" },
  { salt: "Ferrous Ascorbate", aliases: ["iron", "dexorange", "orofer"], commonStrengths: ["100mg"], category: "Iron Supplement" },
  { salt: "Folic Acid", aliases: ["folvite", "vitamin b9"], commonStrengths: ["1.5mg", "5mg"], category: "Vitamins & Supplements" },
  { salt: "Alpha Lipoic Acid", aliases: ["ala"], commonStrengths: ["100mg", "200mg"], category: "Antioxidant / Neuropathy" },
  { salt: "Zinc Sulphate", aliases: ["zinc", "zincovit"], commonStrengths: ["20mg", "20mg/5ml", "50mg"], category: "Minerals" },
  { salt: "Ascorbic Acid (Vitamin C)", aliases: ["vit c", "vitamin c", "limcee", "celin"], commonStrengths: ["500mg"], category: "Vitamins & Supplements" },
  { salt: "Pyridoxine (Vitamin B6)", aliases: ["vit b6", "vitamin b6"], commonStrengths: ["1.5mg", "3mg", "10mg"], category: "Vitamins & Supplements" },
  { salt: "Doxylamine Succinate", aliases: ["doxinate"], commonStrengths: ["10mg", "20mg"], category: "Antiemetic (Pregnancy)" },

  // Eye & ENT
  { salt: "Carboxymethylcellulose", aliases: ["cmc", "refresh tears"], commonStrengths: ["0.5% w/v", "1% w/v"], category: "Ophthalmic Lubricant" },
  { salt: "Tobramycin", aliases: ["toba"], commonStrengths: ["0.3% w/v"], category: "Ophthalmic Antibiotic" },
  { salt: "Xylometazoline", aliases: ["otrivin"], commonStrengths: ["0.05% w/v", "0.1% w/v"], category: "Nasal Decongestant" },
  { salt: "Oxymetazoline", aliases: ["nasivion"], commonStrengths: ["0.025% w/v", "0.05% w/v"], category: "Nasal Decongestant" },
];

/** Splits a joined composition string (e.g. "A + B + C") into trimmed non-empty chips. */
export function parseCompositionChips(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split("+")
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Normalizes and joins composition chips into a single canonical string ("A + B"). */
export function formatCompositionChips(chips: readonly string[]): string {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of chips) {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(clean);
  }
  return normalized.join(" + ");
}

/** Appends a composition chip if not already present (case-insensitive). */
export function addCompositionChip(chips: readonly string[], nextChip: string): string[] {
  const clean = nextChip.replace(/\s+/g, " ").trim();
  if (!clean) return [...chips];
  const lower = clean.toLowerCase();
  if (chips.some((c) => c.trim().toLowerCase() === lower)) {
    return [...chips];
  }
  return [...chips, clean];
}

/**
 * Searches the curated Indian pharma salt dictionary (plus optional tenant custom salts)
 * by canonical name or aliases (e.g. "pcm" -> "Paracetamol").
 */
export function searchSaltSuggestions(
  query: string,
  extraSalts: readonly string[] = [],
  limit = 8,
): SaltSuggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return INDIAN_PHARMA_SALTS.slice(0, limit).map((entry) => ({
      salt: entry.salt,
      category: entry.category,
      commonStrengths: entry.commonStrengths,
    }));
  }

  const scored: { score: number; item: SaltSuggestion }[] = [];
  const seenSalts = new Set<string>();

  for (const entry of INDIAN_PHARMA_SALTS) {
    const saltLower = entry.salt.toLowerCase();
    const matchedAlias = entry.aliases.find((a) => a.toLowerCase().includes(q));
    let score = 0;

    if (saltLower === q) score = 100;
    else if (saltLower.startsWith(q)) score = 90;
    else if (entry.aliases.some((a) => a.toLowerCase() === q)) score = 85;
    else if (entry.aliases.some((a) => a.toLowerCase().startsWith(q))) score = 75;
    else if (saltLower.includes(q)) score = 60;
    else if (matchedAlias) score = 50;

    if (score > 0) {
      seenSalts.add(saltLower);
      scored.push({
        score,
        item: {
          salt: entry.salt,
          category: entry.category,
          commonStrengths: entry.commonStrengths,
          ...(matchedAlias && !saltLower.includes(q) ? { matchedAlias } : {}),
        },
      });
    }
  }

  for (const rawCustom of extraSalts) {
    const clean = rawCustom.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seenSalts.has(lower) || !lower.includes(q)) continue;
    seenSalts.add(lower);
    scored.push({
      score: lower.startsWith(q) ? 65 : 40,
      item: {
        salt: clean,
        category: "Used in your store",
        commonStrengths: [],
        isCustom: true,
      },
    });
  }

  scored.sort((a, b) => b.score - a.score || a.item.salt.localeCompare(b.item.salt));
  return scored.slice(0, limit).map((s) => s.item);
}
