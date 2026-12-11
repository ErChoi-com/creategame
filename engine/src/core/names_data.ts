/**
 * Word lists for names.ts (world-sim-plan §2.1, "Names").
 *
 * Comma-separated. Two rules keep every generated name unique, and test/names.test.ts checks them:
 * a genre noun belongs to one genre only, and adjectives and genre nouns are single words.
 */

const list = (s: string): readonly string[] => s.split(',').map((w) => w.trim()).filter(Boolean);

export interface Culture {
  readonly first: readonly string[];
  readonly last: readonly string[];
  /** How many new first and last names the letter model adds to the lists above. */
  readonly newFirst: number;
  readonly newLast: number;
}

/** The first culture listed is the one whose names mix freely with every other. */
export const CULTURES: readonly Culture[] = [
  { // anglo
    first: list(`Julian,Alistair,Vivienne,Declan,Genevieve,Sterling,Rosamund,Cassian,Camille,Beatrice,Jasper,Rowan,Delilah,Orson,Evander,
      Camilla,Gideon,Beatrix,Corin,Daphne,Tobias,Fintan,Isla,Eamon,Thalia,Arthur,Gwendolyn,Felix,Clara,Graham,Milo,Hazel,Silas,Celia,Jonah,
      Ruth,Marcus,Vera,Owen,Tess,Hugo,Ezra,Cole,Reid,Adele,Alden,Amelia,Audrey,August,Avery,Barrett,Blythe,Brennan,Briony,Callum,Cecily,
      Charlotte,Claude,Colette,Conrad,Cordelia,Dashiell,Dell,Dinah,Dominic,Edith,Elliot,Eloise,Emmett,Esme,Fletcher,Flora,Frances,Garrett,
      Georgia,Greta,Harriet,Holden,Imogen,Ivy,Joanna,Judith,June,Keaton,Lachlan,Lila,Louisa,Lyle,Mabel,Maeve,Margot,Merritt,Miriam,Nadine,
      Neil,Nell,Nora,Oliver,Opal,Paige,Piers,Quentin,Ray,Roland,Rosalind,Sadie,Saul,Sloane,Spencer,Sylvie,Thea,Theodore,Violet,Wade,
      Warren,Wesley,Willa,Wyatt,Joel,Dana,Kit,Elle`),
    last: list(`Blackwood,Hawthorne,Montgomery,Carmichael,Davenport,Kensington,Kingsley,Sutherland,Abernathy,Pembroke,Fletcher,Mercer,
      Vanderbilt,Ellington,Barrington,Carrington,Winslow,Holloway,Lancaster,Sinclair,Gallagher,Ashby,Calloway,Holt,Pryce,Donovan,MacLeod,
      Blackthorn,Fairfax,Aldridge,Ames,Archer,Atwood,Bancroft,Barlow,Beckett,Bell,Bennett,Bishop,Booth,Bradshaw,Brandt,Brennan,Briggs,
      Brooks,Burke,Caldwell,Callahan,Carver,Chandler,Chapman,Clayton,Coleman,Colfax,Conway,Cooper,Corbett,Crane,Crawford,Crosby,Dalton,
      Danvers,Dawson,Delaney,Dempsey,Dillard,Doyle,Drake,Dunmore,Durham,Eastman,Ellery,Emerson,Everett,Farrow,Finch,Fitzgerald,Flynn,
      Forsythe,Foster,Gable,Garrity,Gentry,Goodwin,Granger,Greer,Hadley,Halloran,Hamlin,Harcourt,Hargrove,Harlow,Hartley,Hayward,Heaton,
      Hollis,Hopper,Huxley,Ingram,Irving,Keane,Kendrick,Kirby,Lambert,Langford,Larkin,Ledger,Lennox,Lockhart,Lowell,Maddox,Marlowe,
      Mathers,Maxwell,Merrick,Middleton,Monroe,Moss,Nash,Newcombe,Oakes,Ogden,Osborne,Paxton,Pearce,Pennington,Porter,Prescott,Quill,
      Radcliffe,Rainey,Ramsey,Redgrave,Remington,Ridley,Rourke,Rutledge,Sawyer,Seaton,Shaw,Sheridan,Sloan,Spalding,Stafford,Stanton,
      Sterling,Strand,Sutton,Talbot,Tanner,Thackeray,Thorne,Tolliver,Trask,Underhill,Vance,Vickers,Wakefield,Walsh,Ward,Warrick,Weston,
      Whitaker,Whitlock,Wilder,Wingate,Wolcott,Wray,Yardley`),
    newFirst: 80, newLast: 80,
  },
  { // romance languages
    first: list(`Valentina,Santiago,Mateo,Lucia,Lorenzo,Marisol,Thiago,Esteban,Camila,Rodrigo,Renata,Alonso,Valeria,Emiliano,Fernanda,
      Dario,Paloma,Carmen,Javier,Adriana,Joaquin,Catalina,Bianca,Marcela,Diego,Rafael,Pilar,Elena,Gabriel,Tomas,Ines,Rosa,Lucian,
      Alejandra,Alessio,Amparo,Andres,Antonella,Aurelio,Beatriz,Benicio,Camilo,Carlota,Cecilia,Ciro,Consuelo,Cristobal,Dante,Dolores,
      Eduardo,Emilia,Enzo,Esperanza,Fabiola,Felipe,Francesca,Giancarlo,Graciela,Guillermo,Hernan,Ignacio,Isadora,Julieta,Leandro,
      Leonor,Liliana,Luciana,Manuela,Matteo,Mercedes,Nicolas,Noemi,Octavio,Ofelia,Paulina,Rocio,Romina,Salvador,Sergio,Soledad,
      Ximena,Yolanda`),
    last: list(`Castellano,Belmonte,Valenzuela,Guerrero,Quintana,Del Toro,Salazar,Palacios,Santoro,Mendoza,Cardozo,Fuentes,Estrada,
      Paredes,Camacho,Alvarez,Delgado,Vasquez,Morales,Rios,Correa,Silva,Castillo,Acosta,Aguilar,Alarcon,Almeida,Amato,Aranda,Arroyo,
      Barbieri,Barrios,Benavides,Bermudez,Blanco,Cabrera,Calderon,Campos,Cano,Carbone,Cardenas,Carrasco,Casillas,Cervantes,Cisneros,
      Contreras,Cordero,Cortez,Cruz,DeLuca,Duarte,Escobar,Espinoza,Ferrara,Figueroa,Flores,Fontana,Gallardo,Galvan,Garza,Gimenez,
      Ibarra,Juarez,Lagos,Lombardi,Lozano,Luna,Macedo,Maldonado,Marchetti,Medina,Mejia,Miranda,Molina,Montero,Moreno,Navarro,Ochoa,
      Olivares,Ortega,Pacheco,Pagano,Peralta,Pineda,Ponce,Quiroga,Rendon,Reyes,Rivera,Robles,Romano,Rosales,Rossi,Saavedra,Salinas,
      Sandoval,Serrano,Solis,Soto,Tavares,Toledo,Trevino,Urbina,Valdez,Valencia,Varela,Vega,Velasco,Villanueva,Zamora,Zavala`),
    newFirst: 80, newLast: 80,
  },
  { // East Asian: surnames and given names are closed sets, so the model adds none
    first: list(`Kenji,Mei-Ling,Kaito,Haruto,Soo-jin,Daiki,Chae-won,Hiroshi,Min-ho,Kazuki,Yuna,Tae-hyun,Bowen,Akira,Bao,Eun-ji,Fumiko,
      Ha-jun,Jia,Kenshin,Ren,Hina,Jun,Sora,Linh,Da-hee,Gemma,Ai,Asuka,Chiyo,Daichi,Emi,Haruka,Hikari,Isamu,Itsuki,Kana,Keiko,Kenta,
      Mai,Makoto,Mio,Naoki,Natsumi,Rika,Riku,Ryo,Sakura,Shinji,Sota,Takumi,Yui,Yuto,Bo-ram,Dong-hyun,Ji-ho,Ji-woo,Joon,Kyung-soo,
      Min-seo,Seo-yeon,Seung-woo,So-hee,Sung-min,Ye-jin,Yoon-ah,Ah-ra,Chun,Fang,Hao,Hui-min,Jian,Jing,Lan,Li-na,Mei,Ming,Qing,
      Rui,Shan,Tian,Wei,Xia,Xiang,Yan,Yi,Ying,Yue,Zhen,An,Duc,Hanh,Khanh,Minh,Phuong,Quan,Thao,Trang`),
    last: list(`Takahashi,Hayashi,Morimoto,Watanabe,Fujimoto,Miyamoto,Saito,Okada,Park,Tsai,Chow,Yeoh,Suh,Chen,Zhao,Kang,Wu,Kim,Tan,
      Lee,Choi,Zhang,Lin,Hwang,Song,Nguyen,Vong,Abe,Aoki,Arai,Endo,Fujii,Fukuda,Goto,Hara,Hasegawa,Hashimoto,Hirano,Ikeda,Imai,
      Inoue,Ishida,Ishikawa,Ito,Kaneko,Kato,Kimura,Kobayashi,Kondo,Kubo,Maeda,Maruyama,Matsuda,Matsumoto,Mori,Murakami,Nakagawa,
      Nakajima,Nakamura,Nishimura,Ogawa,Ono,Ota,Sakai,Sakamoto,Sasaki,Sato,Shibata,Shimizu,Sugiyama,Suzuki,Takagi,Takeda,Tamura,
      Taniguchi,Ueda,Uchida,Wada,Yamada,Yamaguchi,Yamamoto,Yoshida,Ahn,Bae,Cho,Chung,Han,Hong,Jang,Jeon,Jung,Kwon,Lim,Moon,Nam,
      Oh,Ryu,Seo,Shin,Yang,Yoo,Yoon,Cai,Cao,Chang,Cheng,Deng,Ding,Dong,Fan,Feng,Gao,Guo,He,Hu,Huang,Jiang,Li,Liang,Liu,Lu,Luo,
      Ma,Pan,Peng,Qian,Shen,Shi,Sun,Tang,Wang,Wei,Xie,Xu,Yan,Ye,Yu,Yuan,Zheng,Zhou,Zhu,Bui,Dang,Do,Duong,Ho,Hoang,Le,Ly,Pham,Phan,
      Tran,Truong,Vo,Vu`),
    newFirst: 0, newLast: 0,
  },
  { // South Asian
    first: list(`Vikram,Ananya,Kabir,Rohan,Priya,Farhan,Arjun,Siddharth,Nalini,Devendra,Meera,Leela,Samir,Shreya,Arman,Diya,Karan,Pooja,
      Aarav,Ishaan,Rhea,Sunita,Tariq,Zubin,Dev,Aditi,Aditya,Aisha,Akash,Alia,Amit,Anaya,Aniket,Anjali,Anushka,Avni,Bhavna,Chetan,
      Deepa,Esha,Gauri,Gautam,Harsha,Imran,Indira,Ira,Jai,Kamala,Kavya,Kiran,Lakshmi,Madhav,Manish,Mira,Nandini,Naveen,Neha,Nikhil,
      Nisha,Omkar,Parth,Pranav,Radhika,Rahul,Rajiv,Ranveer,Ravi,Reema,Ritika,Rupal,Sahil,Sameera,Sanjay,Sapna,Shalini,Shiv,
      Sunil,Tanvi,Tara,Uday,Usha,Varun,Vidya,Yash,Zoya`),
    last: list(`Sengupta,Merchant,Sharma,Varma,Choudhury,Deshmukh,Nambiar,Qureshi,Banerjee,Mehta,Bhattacharya,Khurana,Grover,Dhar,
      Kulkarni,Chatterjee,Singhania,Malhotra,Bose,Iyengar,Mukherjee,Agarwal,Ahluwalia,Ansari,Arora,Bajaj,Bakshi,Banik,Bhatt,Chadha,
      Chandran,Chawla,Chopra,Dalal,Das,Desai,Dhawan,Dixit,Dutta,Gandhi,Ghosh,Gill,Goel,Gokhale,Gupta,Hegde,Hussain,Iyer,Jain,Joshi,
      Kakkar,Kapadia,Kapoor,Kashyap,Kaul,Khanna,Krishnan,Kumar,Lal,Mahajan,Mallick,Mathur,Menon,Mishra,Mistry,Mittal,Mitra,Nair,
      Narang,Naidu,Pandey,Parekh,Patel,Patil,Pillai,Raghavan,Raman,Rana,Rao,Rastogi,Reddy,Roy,Sahni,Saxena,Sen,Sethi,Shah,Shetty,
      Shukla,Sinha,Siddiqui,Sood,Srinivasan,Subramanian,Suri,Talwar,Thakur,Trivedi,Vaidya,Venkatesh,Verma,Vohra,Wadhwa`),
    newFirst: 70, newLast: 60,
  },
  { // African and African diaspora
    first: list(`Kwame,Chioma,Idris,Jabari,Amara,Sekou,Bolu,Chike,Desta,Ikenna,Mandla,Tendai,Kofi,Zola,Malik,Nia,Fatima,Sade,Aaliyah,
      Omari,Danai,Adewale,Esi,Femi,Lupita,Habiba,Kalu,Abena,Abiodun,Adaeze,Adanna,Afia,Aisosa,Akosua,Alemu,Amadou,Ama,Aminata,Anele,
      Ayanda,Ayo,Azubuike,Babajide,Bakari,Bisi,Chidi,Chinwe,Chipo,Damola,Dayo,Ebo,Efua,Ekene,Emeka,Eshe,Folake,Funmi,Gbenga,Ifeoma,
      Imani,Isatou,Jelani,Kehinde,Kamau,Kelechi,Kesi,Kwabena,Lerato,Lindiwe,Makena,Mariama,Moussa,Naledi,Nkechi,Nnamdi,Nobuhle,
      Obinna,Ola,Oluchi,Ousmane,Rashida,Sibusiso,Simisola,Tariro,Temi,Thandiwe,Themba,Tiwa,Tunde,Uchenna,Wanjiru,Yaw,Yetunde,Zuri`),
    last: list(`Okafor,Adebayo,Okonjo,Soyinka,Achebe,Mensah,Diop,Diallo,Traoré,Kamara,Mwangi,Balewa,Dlamini,Kenyatta,Appiah,Chizoma,Osei,
      Nkosi,Boateng,Sesay,Keita,Toure,Eze,Abara,Acheampong,Adeleke,Adeyemi,Agyeman,Akande,Amadi,Amoah,Ankrah,Asante,Awolowo,Ayuk,
      Bah,Balogun,Bamgbose,Banda,Barry,Bello,Chukwu,Cisse,Conteh,Coulibaly,Danso,Darko,Diakite,Dogbe,Effiong,Ekwueme,Fadipe,Fofana,
      Gueye,Ibekwe,Igwe,Jalloh,Juma,Kallon,Kariuki,Kiplagat,Konate,Koroma,Kouyate,Lawal,Maduka,Mahlangu,Makori,Mbeki,Mbatha,
      Mokoena,Moyo,Mutasa,Ncube,Ndiaye,Ndlovu,Ngema,Nwosu,Nyambura,Obi,Ochieng,Odhiambo,Ofori,Ogundipe,Ojo,Okeke,Okoro,Oladipo,
      Onyeka,Opoku,Otieno,Owusu,Oyelaran,Quaye,Sarpong,Sankara,Sisulu,Sow,Tembo,Uzor,Wekesa,Yeboah,Zulu`),
    newFirst: 60, newLast: 50,
  },
  { // Nordic, Slavic and central European
    first: list(`Nikolai,Astrid,Soren,Stellan,Kazimir,Sigrid,Mikhail,Linnea,Henrik,Viggo,Oksana,Gunnar,Yelena,Matthias,Grete,Tove,
      Torstein,Milla,Luka,Daria,Elin,Anton,Karin,Bjorn,Annika,Lev,Agnieszka,Aleksei,Alina,Anders,Andrzej,Anja,Arvid,Axel,Bogdan,
      Brigitta,Casimir,Dagny,Dmitri,Dorota,Eero,Eirik,Elke,Emil,Erik,Eskil,Fredrik,Freja,Gustav,Halvard,Hedda,Ilse,Ingrid,Irina,
      Ivo,Jannik,Jarek,Joakim,Kasper,Katarzyna,Klaus,Konstantin,Lars,Leif,Lotte,Magnus,Maja,Marek,Mattias,Mika,Milena,Nadia,Nils,
      Olek,Petra,Piotr,Radek,Rasmus,Runa,Saga,Sanna,Signe,Stanislav,Sunniva,Svetlana,Tanja,Teodor,Ulrik,Vadim,Vera,Wiktor,Zbigniew,
      Zofia`),
    last: list(`Bergmann,Volkov,Richter,Lindholm,Nygaard,Larsson,Kruger,Sokolov,Lombard,Zimmerman,Kravitz,Dufresne,Chastain,Renoir,
      Marchand,Sarkisian,Karpov,Lindqvist,Holst,Weber,Vogel,Aaltonen,Abramov,Albrecht,Andersen,Antonov,Baranov,Bauer,Becker,
      Berglund,Bielski,Blom,Brandvold,Dahl,Dubrovsky,Eklund,Engstrom,Falk,Fischer,Forsberg,Gorski,Gran,Gruber,Gustafsson,Haas,
      Hagen,Hallberg,Hartmann,Haugland,Heikkinen,Hoffmann,Holm,Ivanov,Jablonski,Jansson,Jensen,Kaminski,Keller,Kolbeck,Korhonen,
      Kovac,Kowalski,Kozlov,Kranz,Kristensen,Kuznetsov,Laine,Lehmann,Lewandowski,Lind,Lorenz,Lundgren,Makinen,Markovic,Mikkelsen,
      Moller,Morozov,Nikolaidis,Nordin,Novak,Nowak,Nyberg,Olsen,Orlov,Pavlenko,Petrov,Popov,Rasmussen,Rehn,Romanov,Rosenquist,
      Sandberg,Schaefer,Schneider,Seidel,Skarsvik,Solberg,Strand,Sundqvist,Szymanski,Thorsen,Ulvik,Vasiliev,Virtanen,Wagner,
      Wikstrom,Winther,Wojcik,Zielinski`),
    newFirst: 80, newLast: 70,
  },
  { // Middle Eastern and North African
    first: list(`Cyrus,Darius,Samira,Soraya,Kian,Navid,Shirin,Reza,Farid,Bassem,Layla,Amin,Dounia,Ghazal,Hamid,Jamil,Leila,Adel,Amal,
      Amira,Anis,Arash,Aziz,Azadeh,Bahar,Basma,Behnam,Dalia,Dariush,Ehsan,Elias,Emad,Fadi,Faris,Farah,Feryal,Golnaz,Hadi,Hala,Hana,
      Hassan,Hedieh,Hisham,Ibrahim,Jaleh,Jawad,Karim,Karima,Khaled,Laleh,Lina,Maha,Mahsa,Majid,Mariam,Marwan,Maryam,Mehdi,Mina,
      Mona,Nabil,Nadim,Nasrin,Nazanin,Nima,Noor,Omid,Parisa,Payam,Rami,Rana,Rasha,Roya,Saad,Sahar,Salim,Salma,Sami,Sanaz,Selim,
      Shadi,Sina,Soheil,Tamara,Tarek,Wael,Yara,Yasmin,Youssef,Zahra,Zeina,Ziad`),
    last: list(`Al-Mansoor,Tehrani,Haddad,Koushan,Bagheri,Farhadi,Darzi,Soltani,Khoury,Shammas,Najafi,Boulos,Ghanem,Malki,Zand,Hakimi,
      Abbasi,Abboud,Ahmadi,Akbari,Alami,Amari,Amini,Antoun,Asadi,Ashkar,Assaf,Awad,Azar,Azimi,Bahrami,Barakat,Baz,Benali,Bitar,
      Chamoun,Chedid,Daher,Dagher,Darwish,Ebrahimi,Fakhoury,Farahani,Farouk,Fayad,Ghorbani,Habibi,Hamdan,Hariri,Hashemi,Hosseini,
      Issa,Jaber,Jafari,Kanaan,Karimi,Kassab,Kazemi,Khalil,Khatib,Mahdavi,Mansour,Masri,Moghaddam,Mokhtari,Moradi,Mousavi,Nader,
      Naim,Nasser,Nazari,Obeid,Qasim,Rahimi,Rahmani,Rashidi,Rostami,Saab,Sabbagh,Sadeghi,Safavi,Salameh,Sarraf,Shirazi,Tabet,
      Taheri,Toumi,Yazdani,Younes,Zahedi,Zaman,Zeidan`),
    newFirst: 70, newLast: 60,
  },
];

// -- Film titles ---------------------------------------------------------------------------------

export const ADJECTIVES = list(`Abandoned,Absent,Ancient,Ashen,Autumn,Banished,Bare,Barren,Beautiful,Bitter,Blind,Blue,Borrowed,
  Bright,Brittle,Broken,Burning,Buried,Calm,Careless,Certain,Civil,Clean,Clever,Cobalt,Cold,Common,Copper,Counterfeit,Crimson,Crooked,
  Cruel,Curious,Daily,Dangerous,Dark,Dear,Decent,Deep,Delicate,Desperate,Distant,Divine,Double,Dreaming,Drowned,Dry,Early,Eastern,
  Easy,Electric,Elegant,Empty,Endless,Eternal,Evening,Faded,Faithful,False,Familiar,Famous,Fearless,Fierce,Final,Fine,First,Foreign,
  Forgotten,Fortunate,Fragile,Free,Frozen,Gentle,Gilded,Glass,Golden,Good,Graceful,Grand,Gray,Green,Guilty,Half,Hallowed,Hard,Hasty,
  Hidden,High,Hollow,Honest,Humble,Hungry,Idle,Imperfect,Innocent,Inner,Invisible,Iron,Ivory,Jealous,Kindly,Last,Late,Lawful,Lean,
  Little,Living,Lonely,Long,Loose,Lost,Loud,Loyal,Lucky,Lunar,Mad,Marble,Mean,Midnight,Mild,Minor,Missing,Modern,Modest,Mortal,
  Narrow,Native,Naked,Near,New,Noble,Northern,Obedient,Old,Open,Ordinary,Outer,Pale,Paper,Patient,Perfect,Plain,Pleasant,Polite,Poor,
  Precious,Private,Proper,Proud,Public,Pure,Quiet,Radiant,Rare,Reckless,Red,Reluctant,Remote,Restless,Rich,Right,Rough,Royal,Ruined,
  Rusted,Sacred,Sad,Salt,Savage,Scarlet,Secret,Sensible,Serious,Shallow,Sharp,Silent,Silver,Simple,Slender,Slow,Small,Smoke,Soft,
  Solemn,Solitary,Southern,Spare,Split,Stark,Steady,Stolen,Stone,Strange,Stubborn,Sudden,Summer,Sunken,Sweet,Swift,Tender,Thin,
  Thirsty,Torn,True,Twin,Uncertain,Uneasy,Unfinished,Unlikely,Unquiet,Untold,Upper,Useful,Vacant,Vague,Vanishing,Velvet,Violent,
  Virtuous,Wandering,Wanted,Warm,Wasted,Weary,Western,White,Wicked,Wide,Wild,Willing,Winter,Wise,Worthy,Wounded,Young`);

/** Bare things: "Salt of ___", "___ and Silence". */
export const THINGS = list(`Silence,Mercy,Ash,Rain,Snow,Dust,Gold,Fire,Water,Bone,Honey,Thunder,Fever,Grace,
  Ruin,Glory,Sorrow,Hunger,Patience,Luck,Faith,Doubt,Reason,Memory,Distance,Weather,Daylight,Moonlight,Twilight,
  August,September,April,November,Spring,Fortune,Consequence,Obedience,Innocence,Devotion,Envy,Pride,Shame,Regret,Longing,
  Wonder,Courage,Caution,Chance,Fate,Duty,Debt,Trust,Truth,Rumor,Gossip,Appetite,Restraint,Surrender,Revenge,Forgiveness,Gratitude,
  Neglect,Ambition,Sleep,Waking,Leaving,Returning,Falling,Rising,Waiting,Forgetting,Wanting,Light,Shadow,Noise,Heat,Frost,Fog,Tides,
  Wool,Silk,Linen,Ink,Paint,Cedar,Clay,Amber,Vinegar,Sugar,Milk,Wine,Bread,Money,Wire,Static,Chalk`);

/** Places. A name here must not contain " of ". */
export const PLACES = list(`the Harbor,the Narrows,the Lowlands,the Highlands,the Flats,the Basin,the Delta,the Coast,the Interior,
  the Valley,the Ridge,the Reservoir,the Orchard,the Quarry,the Foundry,the Mill,the Docks,the Ferry,the Crossing,the Junction,
  the Border,the Capital,the Suburbs,the Old Quarter,the East Side,the West End,the North Shore,the South Fork,the Far Bank,
  the Salt Marsh,the Pine Barrens,the Dry Lake,the High Desert,the Black Hills,the Long Island,Carver Street,Mulberry Lane,
  Orchard Road,Sable Avenue,Linden Court,Tenth Avenue,Canal Street,Harbor Road,Chapel Row,Foundry Lane,Bellwether Drive,Ashby Close,
  Port Avel,Saint Aubyn,New Carthage,Cold Spring,Mercy Falls,Halloway,Ardmore,Belle Rive,Cinder Bay,Dunmore,Elk Hollow,Fairhaven,
  Greyfield,Harrow Gate,Ironwood,Juniper Flats,Kestrel Point,Larkspur,Marrow Creek,Nettle Bend,Orison,Pale Water,Quillen,Ravenna,
  Stillwell,Thornby,Umber Ridge,Vesper Hill,Wickham,Yarrow,Zion Fork,Alder Springs,Blackwater,Cutler County,Dry Fork,Eastgate,
  Fallow Pines,Gannet Rock,Hollis Ferry,Ibis Key,Jericho Mills,Kingfisher Bay,Lantern Hill,Meridian,Northfield,Ochre Valley,
  Pilot Knob,Quiet Harbor,Redbank,Sorrel,Tallow Creek,Upland,Verity,Westerly,Amberly,Brightwater,Caddo Bend,Delphine,Evergreen Gap,
  Foxglove,Gilead,Hawthorn Cross,Lisbon,Marseille,Havana,Tangier,Montevideo,Trieste,Lagos,Osaka,Busan,Jaipur,Tbilisi,Bergen,
  Gdansk,Valparaiso,Oaxaca,Memphis,Savannah,Duluth,Tulsa,Reno,Fresno,Buffalo,Galveston`);

/** Each noun belongs to exactly one genre. That is what keeps two genres' titles apart. */
export const GENRE_NOUNS: Readonly<Record<string, readonly string[]>> = {
  drama: list(`Inheritance,Daughter,Harvest,Confession,Letters,House,Season,Garden,Father,Brother,Sister,Widow,Testimony,Estate,Table,
    Keeper,Reckoning,Homecoming,Apology,Promise,Household,Marriage,Orphan,Elegy,Vigil,Portrait,Pilgrim,Tenant,Teacher,Doctor,
    Shepherd,Weight,Burden,Kindness,Quarrel,Farewell,Will,Heirloom,Photograph,Porch,Kitchen,Window,Mother,Son,Stranger,Neighbor,
    Congregation,Hearing,Verdict,Sermon,Recital,Funeral,Anniversary,Eulogy,Sacrifice,Ledger,Orchardist,Mile,Years,Hours`),
  comedy: list(`Wedding,Reunion,Roommate,Weekend,Mixup,Scheme,Bachelor,Landlord,Vacation,Intern,Mascot,Pageant,Bake-Off,Caterer,
    Groomsman,Bridesmaid,In-Laws,Timeshare,Rehearsal,Sleepover,Carpool,Potluck,Raffle,Substitute,Temp,Understudy,Houseguest,Fiasco,
    Shindig,Hustle,Gamble,Sidekick,Nemesis,Therapist,Valet,Magician,Mayor,Uncle,Cousin,Goat,Parrot,Poodle,Walrus,Lobster,Casserole,
    Toupee,Minivan,Karaoke,Bowler,Amateur,Genius,Nobody,Impostor,Chaperone,Honeymoon,Audition,Refund,Deadline,Promotion,Detour`),
  action: list(`Strike,Siege,Vector,Payload,Extraction,Vanguard,Asset,Contract,Pursuit,Breach,Convoy,Gauntlet,Hammer,Warhead,Raider,
    Sentinel,Outpost,Ambush,Standoff,Firestorm,Blackout,Crossfire,Manhunt,Rampage,Retaliation,Mercenary,Commando,Sniper,Target,
    Mission,Operative,Fugitive,Bounty,Arsenal,Fortress,Blade,Fist,Bullet,Impact,Detonation,Takedown,Overdrive,Freefall,Redline,
    Showdown,Onslaught,Lockdown,Cargo,Hijack,Skyline,Marksman,Courier,Bodyguard,Gunship,Frontline,Rescue,Escape,Protocol,Thunderbolt,Recoil`),
  horror: list(`Grave,Whisper,Nursery,Cellar,Coven,Ritual,Haunting,Visitor,Attic,Scarecrow,Marrow,Teeth,Howl,Shriek,Crawlspace,
    Wake,Possession,Summoning,Offering,Effigy,Mourner,Gravedigger,Asylum,Chapel,Crypt,Shroud,Specter,Changeling,Doll,Mirror,Well,
    Root,Thicket,Hive,Parasite,Famine,Sleepwalker,Midwife,Sacrament,Curse,Omen,Plague,Séance,Puppet,Thing,Lodger,Knocking,
    Smile,Hush,Harrowing,Infestation,Revenant,Wraith,Husk,Gloom,Maw,Vessel,Burrow,Lullaby`),
  thriller: list(`Witness,Alibi,Suspect,Informant,Cipher,Dossier,Wiretap,Decoy,Hostage,Ransom,Motive,Evidence,Surveillance,Deception,
    Conspiracy,Defector,Handler,Interrogation,Transcript,Leak,Blackmail,Stalker,Accomplice,Affidavit,Disappearance,Passenger,
    Peephole,Tape,Signal,Frequency,Password,Archive,Safehouse,Checkpoint,Embassy,Auditor,Whistleblower,Tipster,Lookout,
    Shadowing,Tail,Trap,Gambit,Pretext,Cover-Up,Fallout,Aftermath,Silencer,Insider,Source,Sleeper,File,Footage,Timeline,Lie
    ,Switch,Blindspot,Countdown`),
  romance: list(`Sweetheart,Courtship,Serenade,Valentine,Kiss,Proposal,Admirer,Rendezvous,Waltz,Yearning,Bouquet,Billet,
    Engagement,Elopement,Embrace,Heart,Darling,Beloved,Suitor,Matchmaker,Dance,Duet,Postcard,Keepsake,Locket,Sunrise,Promenade,
    Picnic,Balcony,Lantern,Ferryboat,Interlude,Affair,Crush,Vow,Ring,Melody,Sonnet,Petal,Rosebush,Soulmate,Penpal,Housemate,
    Sweetbriar,Mistletoe,Moonrise,Springtime,Paramour,Flame,Sweetness,Tryst,Devotee,Companion,Confidant,Encounter,
    Platform,Overture,Blush,Honeybee,Almanac`),
  scifi: list(`Horizon,Paradox,Colony,Singularity,Orbit,Quasar,Nebula,Android,Clone,Synthetic,Simulation,Anomaly,Transmission,Voyager,
    Starship,Terraform,Gravity,Eclipse,Comet,Satellite,Machine,Algorithm,Upload,Cortex,Genome,Mutation,Cryosleep,Wormhole,Parallax,
    Entropy,Continuum,Automaton,Replicant,Station,Module,Beacon,Probe,Frontier,Exodus,Terrarium,Hyperdrive,Mainframe,Oracle,
    Perihelion,Aurora,Void,Lattice,Nanite,Sentience,Timestream,Outlander,Moonbase,Redshift,Starfall,Datacore,Impulse,Reactor,Zenith,
    Thruster,Prototype`),
  period: list(`Duchess,Regent,Courtier,Governess,Squire,Abbess,Cartographer,Apothecary,Seamstress,Stonemason,Falconer,Chancellor,
    Heiress,Baron,Viscount,Countess,Dowager,Steward,Scribe,Chronicle,Crown,Throne,Dynasty,Rebellion,Armistice,Treaty,Crusade,
    Voyage,Carriage,Manor,Abbey,Citadel,Garrison,Cathedral,Tapestry,Portraitist,Minstrel,Midshipman,Admiral,Corsair,Highwayman,
    Printer,Clockmaker,Glassblower,Weaver,Tanner,Chandler,Lamplighter,Telegraph,Locomotive,Salon,Ballroom,Covenant,Charter,
    Succession,Pretender,Emissary,Legate,Margrave,Consort`),
  family: list(`Puppy,Treehouse,Lighthouse,Dragon,Tinbot,Kitten,Pony,Otter,Penguin,Hedgehog,Wizard,Fort,Backpack,Compass,
    Rocket,Balloon,Carousel,Playground,Clubhouse,Snowman,Firefly,Acorn,Pinecone,Kite,Sandcastle,Treasure,Map,Quest,Adventure,
    Pirate,Giant,Gnome,Unicorn,Dinosaur,Beaver,Badger,Raccoon,Sparrow,Turtle,Dolphin,Panda,Cub,Duckling,Toymaker,Zookeeper,
    Campfire,Satchel,Wishbone,Button,Mitten,Lunchbox,Nightlight,Storybook,Moonbeam,Pebble,Whistle,Sprout,Alleycat,Yeti`),
  crime: list(`Syndicate,Heist,Racket,Godfather,Enforcer,Bookie,Loanshark,Fixer,Getaway,Vault,Score,Caper,Hitman,Bagman,Kingpin,
    Underboss,Precinct,Detective,Sergeant,Parole,Warrant,Indictment,Sentence,Prison,Cartel,Smuggler,Counterfeiter,Forger,Burglar,
    Pickpocket,Grifter,Swindle,Shakedown,Kickback,Payoff,Stickup,Robbery,Homicide,Conman,Snitch,Turncoat,Gang,Crew,Outfit,
    Laundromat,Pawnshop,Poolroom,Backroom,Speakeasy,Bankroll,Lockpick,Safecracker,Wheelman,Lineup,Bail,Docket,Jury,
    Prosecutor,Warden,Stash`),
  fantasy: list(`Sorcerer,Kingdom,Enchantress,Griffin,Spellbook,Talisman,Warlock,Druid,Realm,Prophecy,Amulet,Wyvern,Elf,Dwarf,Goblin,
    Troll,Sceptre,Rune,Grimoire,Phoenix,Basilisk,Faerie,Necromancer,Paladin,Valkyrie,Labyrinth,Chalice,Sword,Shieldmaiden,
    Enchantment,Sorcery,Hobgoblin,Kraken,Centaur,Minotaur,Sylph,Undying,Spellcaster,Archmage,Moonstone,Wand,Bard,Ogre,
    Pegasus,Sprite,Hydra,Chimera,Elixir`),
  western: list(`Rider,Outlaw,Sheriff,Marshal,Deputy,Rancher,Homestead,Stagecoach,Saloon,Gunslinger,Prairie,Mesa,Canyon,Frontiersman,
    Cattleman,Drifter,Bandit,Posse,Rustler,Wrangler,Bronco,Mustang,Corral,Spurs,Holster,Six-Shooter,Tumbleweed,Gulch,
    Railhead,Boomtown,Trailhand,Prospector,Claim,Sodbuster,Lawman,Vaquero,Wagon,Ridgeline,Bluff,Arroyo,Cowhand,Longhorn,
    Range,Hangman,Noose,Gallows,Stampede,Paintbrush,Dustbowl`),
  musical: list(`Chorus,Encore,Showstopper,Finale,Number,Aria,Medley,Ballad,Tapdancer,Chorine,Footlights,Marquee,Revue,Cabaret,Vaudeville,
    Jukebox,Songbook,Showboat,Bandstand,Crooner,Diva,Soprano,Tenor,Baritone,Conductor,Orchestra,Matinee,Starlet,Hoofer,Swing,
    Rhythm,Harmony,Refrain,Spotlight,Showtune,Lyricist,Songwriter,Ensemble,Troupe,Gala,Jamboree,Fanfare,Choreographer,
    Tapshoes,Bandleader`),
  war: list(`Battalion,Trench,Regiment,Platoon,Squadron,Infantry,Paratrooper,Bunker,Foxhole,Beachhead,Flank,Offensive,Retreat,Barrage,
    Bombardier,Gunner,Corporal,Lieutenant,Colonel,Brigade,Division,Armada,Dreadnought,Destroyer,Submarine,Torpedo,Minefield,
    Airstrip,Dogfight,Ceasefire,Occupation,Resistance,Partisan,Medic,Deserter,Conscript,Recruit,Veteran,Battlefield,Salient,
    Redoubt,Sortie,Bayonet,Shrapnel,Ration,Dispatch,Muster`),
  sports: list(`Playoff,Rookie,Underdog,Coach,Quarterback,Pitcher,Slugger,Goalie,Striker,Champion,Halftime,Overtime,Penalty,Varsity,
    Benchwarmer,Tryout,Scrimmage,Pennant,Trophy,Medalist,Marathon,Sprinter,Boxer,Wrestler,Prizefighter,Racer,Caddie,Fairway,
    Racquet,Shortstop,Touchdown,Buzzer,Dugout,Ballpark,Stadium,Bullpen,Team,League,Tournament,Finals,Lineman`),
  superhero: list(`Vigilante,Avenger,Guardian,Crusader,Mutant,Metahuman,Supervillain,Powers,Cape,Cowl,Emblem,Lair,Origin,Hero,Heroine,
    Defender,Protector,Titan,Colossus,Juggernaut,Speedster,Shapeshifter,Telepath,Invulnerable,Mastermind,Archenemy,Henchman,
    Superteam,Watchtower,Sanctum,Ironclad,Stormbringer,Nightwatch,Skyguard,Paragon,Sentry,Megacity,Hideout,Serum,Exosuit,
    Overlord,Vanquisher`),
};

/** What a sequel can be called after the colon. */
export const SUBTITLES = list(`Reckoning,Resurrection,Fallout,Legacy,Redemption,Origins,Aftermath,Homecoming,Uprising,Ascension,Retribution,
  Revelations,Endgame,The Return,The Reply,The Long Way Back,New Blood,Old Debts,Unfinished Business,The Second Act,Judgment,Exile,
  Awakening,Inheritance Day,The Last Stand,No Retreat,Crossing Over,Full Circle,The Next Chapter,Round Two,Double Down,Overtime,
  Nightfall,Daybreak,Fresh Wounds,The Reunion,Deeper Water,Higher Ground,Bad Penny,Hard Landing,Long Shadow,The Encore,Afterglow,
  Bitter End,Open Season,Hour Zero,The Sequel Nobody Ordered,Back for More,The Other Side,What Remains,Final Cut,One More Time,
  The Aftershock,Cold Open,Last Orders,Second Wind,The Comeback,Blood Ties,True North,The Reprise`);

// -- Studios -------------------------------------------------------------------------------------

/** The distinctive word of a studio name. No two studios in a world share one. */
export const STUDIO_HEADS = list(`Vanguard,Continental,Centurion,Apex,Broadwing,Gildcroft,Solaria,Pantheon,Dominion,Sovereign,Aegis,
  Ascendant,Palatine,Vesper,Redstone,Palisade,Windward,Highline,Tidewater,Blackthorn,Ironwood,Stonegate,Crosswind,Deepwater,Suncrest,
  Timberline,Juniper,Cinder,Granite,Saffron,Halcyon,Archer,Drafting Table,Copperline,Driftwood,Emberly,Foxfire,Gable & Crane,Harrier,
  Ibis,Jackdaw,Kestrel,Lodestar,Seafarer,Nightjar,Oriel,Pilot Light,Quarry,Rook,Sable,Tallgrass,Umbra,Verdant,Wren,Yellowhammer,
  Zephyr,Albatross,Bellwether,Cormorant,Dovetail,Evenfall,Fathom,Wingspace,Hearthstone,Inkwell,Jetty,Capstone Arch,Longshore,Tesserae,
  Northlight,Outrider,Parapet,Quicksilver,Ravensworth,Larkrise,Thistle,Undertow,Vermilion,Waypoint,Ashgrove,Birchfield,Cobblestone,
  Dunlin,Eastwick,Fernhollow,Gannet,Hollowell,Isinglass,Kingsmere,Larchmont,Merrivale,Nettlebed,Oakhurst,Pennyroyal,Quillfeather,
  Rosewarne,Silverbirch,Thornfield,Upwell,Longview Point,Whitmoor,Amberjack,Bright Harbor,Cold Comet,Day Labor,Empty Chair,Far Field,
  Good Hour,High Water Mark,Iron Lung,Joyride,Kind Stranger,Tall Child,Moon Moth,Night Shift,Old Friend,Paper Lynx,Soft Uproar,
  Red Heron,Hindsight,Tin Roof,Uncommon,Velvet Rope,Odd Trump,Xylograph,Yard Sale,Eleventh Hour,Anchor & Oar,Bracken,Calloway,
  Delmonte,Everard,Fairbanks,Gresham,Harcourt,Ingleby,Jessop,Kilbride,Lockhart,Montrose,Norwood,Ormsby,Prescott,Quimby,Rutherford,
  Stanhope,Treadwell,Ulverston,Vickery,Wolcott`);

export const STUDIO_SUFFIXES = list(`Pictures,Films,Studios,Entertainment,Productions,Media,Releasing,Features,Group,Cinema,Works,
  Film Company,Motion Pictures,Picture House`);

/**
 * Compound studio names (companies-plan §4.6, "Names": a 200-year world must not repeat them): a root and an ending,
 * as in the listed Ironwood, Stonegate and Ravensworth. Each pairing not already listed is one more studio head.
 */
export const STUDIO_ROOTS = list(`Raven,Iron,Stone,Thorn,Silver,Ash,Birch,Oak,Elder,Gold,Black,White,Red,Hollow,Winter,Summer,North,West,
  East,South,Bright,Star,Moon,Sun,Storm,Wolf,Fox,Hawk,Lark,Elm,Maple,Cedar,Willow,Bramble,Heather,Copper,Amber,Glass,Salt,Cloud,
  Rain,Frost,Ember,Hart,Swan,Heron,Kings,Queens,Marsh,Hazel`);
export const STUDIO_ENDS = list(`wood,gate,field,worth,mere,ford,brook,ridge,vale,crest,haven,light,stone,more,wick,ley,hurst,dale,
  combe,holm,shaw,mont,view,point,well,bridge,croft,fell,water,cliff`);

