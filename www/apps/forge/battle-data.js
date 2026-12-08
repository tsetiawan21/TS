/* Battle: the words. Bible verses (King James Version, public domain), the seven sins with their virtues, and the short texts used on the screens.
   Plain data, no code. battle.js reads it; v-battle.js shows it. */
window.FBD = (function () {
  'use strict';
  var TR = 'KJV';

  /* every verse is one entry: id, reference, text */
  var VS = [
    /* purity, eyes, the body */
    { id: '1co6-18', ref: '1 Corinthians 6:18', t: "Flee fornication. Every sin that a man doeth is without the body; but he that committeth fornication sinneth against his own body." },
    { id: '1co6-19', ref: '1 Corinthians 6:19-20', t: "What? know ye not that your body is the temple of the Holy Ghost which is in you, which ye have of God, and ye are not your own? For ye are bought with a price: therefore glorify God in your body, and in your spirit, which are God's." },
    { id: 'job31-1', ref: 'Job 31:1', t: "I made a covenant with mine eyes; why then should I think upon a maid?" },
    { id: 'mat5-28', ref: 'Matthew 5:28', t: "But I say unto you, That whosoever looketh on a woman to lust after her hath committed adultery with her already in his heart." },
    { id: '2ti2-22', ref: '2 Timothy 2:22', t: "Flee also youthful lusts: but follow righteousness, faith, charity, peace, with them that call on the Lord out of a pure heart." },
    { id: 'psa51-10', ref: 'Psalm 51:10', t: "Create in me a clean heart, O God; and renew a right spirit within me." },
    { id: 'psa119-9', ref: 'Psalm 119:9', t: "Wherewithal shall a young man cleanse his way? by taking heed thereto according to thy word." },
    { id: 'psa119-11', ref: 'Psalm 119:11', t: "Thy word have I hid in mine heart, that I might not sin against thee." },
    { id: 'pro4-23', ref: 'Proverbs 4:23', t: "Keep thy heart with all diligence; for out of it are the issues of life." },
    { id: 'pro4-25', ref: 'Proverbs 4:25-27', t: "Let thine eyes look right on, and let thine eyelids look straight before thee. Ponder the path of thy feet, and let all thy ways be established. Turn not to the right hand nor to the left: remove thy foot from evil." },
    { id: 'rom13-14', ref: 'Romans 13:14', t: "But put ye on the Lord Jesus Christ, and make not provision for the flesh, to fulfil the lusts thereof." },
    { id: 'gal5-16', ref: 'Galatians 5:16', t: "This I say then, Walk in the Spirit, and ye shall not fulfil the lust of the flesh." },
    { id: 'jas1-14', ref: 'James 1:14-15', t: "But every man is tempted, when he is drawn away of his own lust, and enticed. Then when lust hath conceived, it bringeth forth sin: and sin, when it is finished, bringeth forth death." },
    { id: 'php4-8', ref: 'Philippians 4:8', t: "Finally, brethren, whatsoever things are true, whatsoever things are honest, whatsoever things are just, whatsoever things are pure, whatsoever things are lovely, whatsoever things are of good report; if there be any virtue, and if there be any praise, think on these things." },
    { id: '1th4-3', ref: '1 Thessalonians 4:3-4', t: "For this is the will of God, even your sanctification, that ye should abstain from fornication: That every one of you should know how to possess his vessel in sanctification and honour;" },
    { id: 'tit2-11', ref: 'Titus 2:11-12', t: "For the grace of God that bringeth salvation hath appeared to all men, Teaching us that, denying ungodliness and worldly lusts, we should live soberly, righteously, and godly, in this present world;" },
    { id: 'rom6-12', ref: 'Romans 6:12', t: "Let not sin therefore reign in your mortal body, that ye should obey it in the lusts thereof." },
    { id: 'rom6-14', ref: 'Romans 6:14', t: "For sin shall not have dominion over you: for ye are not under the law, but under grace." },
    { id: 'rom12-1', ref: 'Romans 12:1-2', t: "I beseech you therefore, brethren, by the mercies of God, that ye present your bodies a living sacrifice, holy, acceptable unto God, which is your reasonable service. And be not conformed to this world: but be ye transformed by the renewing of your mind, that ye may prove what is that good, and acceptable, and perfect, will of God." },
    /* temptation and the way out */
    { id: '1co10-13', ref: '1 Corinthians 10:13', t: "There hath no temptation taken you but such as is common to man: but God is faithful, who will not suffer you to be tempted above that ye are able; but will with the temptation also make a way to escape, that ye may be able to bear it." },
    { id: 'jas4-7', ref: 'James 4:7-8', t: "Submit yourselves therefore to God. Resist the devil, and he will flee from you. Draw nigh to God, and he will draw nigh to you." },
    { id: 'mat26-41', ref: 'Matthew 26:41', t: "Watch and pray, that ye enter not into temptation: the spirit indeed is willing, but the flesh is weak." },
    { id: 'heb4-15', ref: 'Hebrews 4:15-16', t: "For we have not an high priest which cannot be touched with the feeling of our infirmities; but was in all points tempted like as we are, yet without sin. Let us therefore come boldly unto the throne of grace, that we may obtain mercy, and find grace to help in time of need." },
    /* strength and staying the course */
    { id: 'php4-13', ref: 'Philippians 4:13', t: "I can do all things through Christ which strengtheneth me." },
    { id: 'isa41-10', ref: 'Isaiah 41:10', t: "Fear thou not; for I am with thee: be not dismayed; for I am thy God: I will strengthen thee; yea, I will help thee; yea, I will uphold thee with the right hand of my righteousness." },
    { id: '2co12-9', ref: '2 Corinthians 12:9', t: "And he said unto me, My grace is sufficient for thee: for my strength is made perfect in weakness." },
    { id: 'psa46-1', ref: 'Psalm 46:1', t: "God is our refuge and strength, a very present help in trouble." },
    { id: 'isa40-31', ref: 'Isaiah 40:31', t: "But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint." },
    { id: 'jos1-9', ref: 'Joshua 1:9', t: "Have not I commanded thee? Be strong and of a good courage; be not afraid, neither be thou dismayed: for the LORD thy God is with thee whithersoever thou goest." },
    { id: 'eph6-10', ref: 'Ephesians 6:10-11', t: "Finally, my brethren, be strong in the Lord, and in the power of his might. Put on the whole armour of God, that ye may be able to stand against the wiles of the devil." },
    { id: 'gal6-9', ref: 'Galatians 6:9', t: "And let us not be weary in well doing: for in due season we shall reap, if we faint not." },
    { id: '1co16-13', ref: '1 Corinthians 16:13', t: "Watch ye, stand fast in the faith, quit you like men, be strong." },
    { id: 'heb12-1', ref: 'Hebrews 12:1', t: "Wherefore seeing we also are compassed about with so great a cloud of witnesses, let us lay aside every weight, and the sin which doth so easily beset us, and let us run with patience the race that is set before us," },
    { id: '2ti1-7', ref: '2 Timothy 1:7', t: "For God hath not given us the spirit of fear; but of power, and of love, and of a sound mind." },
    { id: 'pro25-28', ref: 'Proverbs 25:28', t: "He that hath no rule over his own spirit is like a city that is broken down, and without walls." },
    /* after a fall: get up again */
    { id: 'pro24-16', ref: 'Proverbs 24:16', t: "For a just man falleth seven times, and riseth up again: but the wicked shall fall into mischief." },
    { id: 'mic7-8', ref: 'Micah 7:8', t: "Rejoice not against me, O mine enemy: when I fall, I shall arise; when I sit in darkness, the LORD shall be a light unto me." },
    { id: '1jn1-9', ref: '1 John 1:9', t: "If we confess our sins, he is faithful and just to forgive us our sins, and to cleanse us from all unrighteousness." },
    { id: 'lam3-22', ref: 'Lamentations 3:22-23', t: "It is of the LORD'S mercies that we are not consumed, because his compassions fail not. They are new every morning: great is thy faithfulness." },
    { id: 'rom8-1', ref: 'Romans 8:1', t: "There is therefore now no condemnation to them which are in Christ Jesus, who walk not after the flesh, but after the Spirit." },
    { id: 'psa103-12', ref: 'Psalm 103:12', t: "As far as the east is from the west, so far hath he removed our transgressions from us." },
    { id: 'php3-13', ref: 'Philippians 3:13-14', t: "Brethren, I count not myself to have apprehended: but this one thing I do, forgetting those things which are behind, and reaching forth unto those things which are before, I press toward the mark for the prize of the high calling of God in Christ Jesus." },
    { id: 'psa37-24', ref: 'Psalm 37:24', t: "Though he fall, he shall not be utterly cast down: for the LORD upholdeth him with his hand." },
    { id: 'pro28-13', ref: 'Proverbs 28:13', t: "He that covereth his sins shall not prosper: but whoso confesseth and forsaketh them shall have mercy." },
    { id: 'psa51-12', ref: 'Psalm 51:12', t: "Restore unto me the joy of thy salvation; and uphold me with thy free spirit." },
    /* pride */
    { id: 'pro16-18', ref: 'Proverbs 16:18', t: "Pride goeth before destruction, and an haughty spirit before a fall." },
    { id: 'jas4-6', ref: 'James 4:6', t: "But he giveth more grace. Wherefore he saith, God resisteth the proud, but giveth grace unto the humble." },
    { id: '1pe5-6', ref: '1 Peter 5:6', t: "Humble yourselves therefore under the mighty hand of God, that he may exalt you in due time:" },
    { id: 'php2-3', ref: 'Philippians 2:3', t: "Let nothing be done through strife or vainglory; but in lowliness of mind let each esteem other better than themselves." },
    { id: 'luk14-11', ref: 'Luke 14:11', t: "For whosoever exalteth himself shall be abased; and he that humbleth himself shall be exalted." },
    { id: 'mic6-8', ref: 'Micah 6:8', t: "He hath shewed thee, O man, what is good; and what doth the LORD require of thee, but to do justly, and to love mercy, and to walk humbly with thy God?" },
    { id: 'pro11-2', ref: 'Proverbs 11:2', t: "When pride cometh, then cometh shame: but with the lowly is wisdom." },
    /* greed */
    { id: '1ti6-10', ref: '1 Timothy 6:10', t: "For the love of money is the root of all evil: which while some coveted after, they have erred from the faith, and pierced themselves through with many sorrows." },
    { id: 'luk12-15', ref: 'Luke 12:15', t: "And he said unto them, Take heed, and beware of covetousness: for a man's life consisteth not in the abundance of the things which he possesseth." },
    { id: 'heb13-5', ref: 'Hebrews 13:5', t: "Let your conversation be without covetousness; and be content with such things as ye have: for he hath said, I will never leave thee, nor forsake thee." },
    { id: 'mat6-19', ref: 'Matthew 6:19-20', t: "Lay not up for yourselves treasures upon earth, where moth and rust doth corrupt, and where thieves break through and steal: But lay up for yourselves treasures in heaven, where neither moth nor rust doth corrupt, and where thieves do not break through nor steal:" },
    { id: 'act20-35', ref: 'Acts 20:35', t: "I have shewed you all things, how that so labouring ye ought to support the weak, and to remember the words of the Lord Jesus, how he said, It is more blessed to give than to receive." },
    { id: 'ecc5-10', ref: 'Ecclesiastes 5:10', t: "He that loveth silver shall not be satisfied with silver; nor he that loveth abundance with increase: this is also vanity." },
    { id: '1ti6-6', ref: '1 Timothy 6:6-8', t: "But godliness with contentment is great gain. For we brought nothing into this world, and it is certain we can carry nothing out. And having food and raiment let us be therewith content." },
    /* envy */
    { id: 'pro14-30', ref: 'Proverbs 14:30', t: "A sound heart is the life of the flesh: but envy the rottenness of the bones." },
    { id: 'jas3-16', ref: 'James 3:16', t: "For where envying and strife is, there is confusion and every evil work." },
    { id: 'gal5-26', ref: 'Galatians 5:26', t: "Let us not be desirous of vain glory, provoking one another, envying one another." },
    { id: 'rom12-15', ref: 'Romans 12:15', t: "Rejoice with them that do rejoice, and weep with them that weep." },
    { id: '1co13-4', ref: '1 Corinthians 13:4', t: "Charity suffereth long, and is kind; charity envieth not; charity vaunteth not itself, is not puffed up," },
    { id: 'psa37-1', ref: 'Psalm 37:1', t: "Fret not thyself because of evildoers, neither be thou envious against the workers of iniquity." },
    { id: 'pro23-17', ref: 'Proverbs 23:17', t: "Let not thine heart envy sinners: but be thou in the fear of the LORD all the day long." },
    /* gluttony and self-control */
    { id: 'pro23-20', ref: 'Proverbs 23:20-21', t: "Be not among winebibbers; among riotous eaters of flesh: For the drunkard and the glutton shall come to poverty: and drowsiness shall clothe a man with rags." },
    { id: '1co10-31', ref: '1 Corinthians 10:31', t: "Whether therefore ye eat, or drink, or whatsoever ye do, do all to the glory of God." },
    { id: '1co6-12', ref: '1 Corinthians 6:12', t: "All things are lawful unto me, but all things are not expedient: all things are lawful for me, but I will not be brought under the power of any." },
    { id: 'pro25-16', ref: 'Proverbs 25:16', t: "Hast thou found honey? eat so much as is sufficient for thee, lest thou be filled therewith, and vomit it." },
    { id: '1co9-25', ref: '1 Corinthians 9:25', t: "And every man that striveth for the mastery is temperate in all things. Now they do it to obtain a corruptible crown; but we an incorruptible." },
    { id: 'gal5-22', ref: 'Galatians 5:22-23', t: "But the fruit of the Spirit is love, joy, peace, longsuffering, gentleness, goodness, faith, meekness, temperance: against such there is no law." },
    /* wrath */
    { id: 'jas1-19', ref: 'James 1:19-20', t: "Wherefore, my beloved brethren, let every man be swift to hear, slow to speak, slow to wrath: For the wrath of man worketh not the righteousness of God." },
    { id: 'eph4-26', ref: 'Ephesians 4:26-27', t: "Be ye angry, and sin not: let not the sun go down upon your wrath: Neither give place to the devil." },
    { id: 'pro15-1', ref: 'Proverbs 15:1', t: "A soft answer turneth away wrath: but grievous words stir up anger." },
    { id: 'pro16-32', ref: 'Proverbs 16:32', t: "He that is slow to anger is better than the mighty; and he that ruleth his spirit than he that taketh a city." },
    { id: 'pro29-11', ref: 'Proverbs 29:11', t: "A fool uttereth all his mind: but a wise man keepeth it in till afterwards." },
    { id: 'rom12-21', ref: 'Romans 12:21', t: "Be not overcome of evil, but overcome evil with good." },
    { id: 'ecc7-9', ref: 'Ecclesiastes 7:9', t: "Be not hasty in thy spirit to be angry: for anger resteth in the bosom of fools." },
    { id: 'pro14-29', ref: 'Proverbs 14:29', t: "He that is slow to wrath is of great understanding: but he that is hasty of spirit exalteth folly." },
    /* sloth */
    { id: 'pro6-6', ref: 'Proverbs 6:6-8', t: "Go to the ant, thou sluggard; consider her ways, and be wise: Which having no guide, overseer, or ruler, Provideth her meat in the summer, and gathereth her food in the harvest." },
    { id: 'pro6-9', ref: 'Proverbs 6:9-11', t: "How long wilt thou sleep, O sluggard? when wilt thou arise out of thy sleep? Yet a little sleep, a little slumber, a little folding of the hands to sleep: So shall thy poverty come as one that travelleth, and thy want as an armed man." },
    { id: 'col3-23', ref: 'Colossians 3:23', t: "And whatsoever ye do, do it heartily, as to the Lord, and not unto men;" },
    { id: 'ecc9-10', ref: 'Ecclesiastes 9:10', t: "Whatsoever thy hand findeth to do, do it with thy might; for there is no work, nor device, nor knowledge, nor wisdom, in the grave, whither thou goest." },
    { id: 'rom12-11', ref: 'Romans 12:11', t: "Not slothful in business; fervent in spirit; serving the Lord;" },
    { id: 'pro13-4', ref: 'Proverbs 13:4', t: "The soul of the sluggard desireth, and hath nothing: but the soul of the diligent shall be made fat." },
    { id: 'pro12-24', ref: 'Proverbs 12:24', t: "The hand of the diligent shall bear rule: but the slothful shall be under tribute." },
    { id: 'eph5-15', ref: 'Ephesians 5:15-16', t: "See then that ye walk circumspectly, not as fools, but as wise, Redeeming the time, because the days are evil." }
  ];

  /* which verses are shown where. guard: the verse of the day and the reminder when Forge opens. urge: the urge screen. slip: after a fall. */
  var POOL = {
    guard: ['1co6-18', 'job31-1', 'php4-13', '2ti2-22', '1co10-13', 'psa51-10', 'pro4-23', 'isa41-10', 'mat5-28', 'psa119-11', 'jas4-7', 'rom12-1', '1co6-19', 'gal5-16', 'jos1-9', 'php4-8',
      'mat26-41', 'isa40-31', 'rom13-14', 'eph6-10', 'pro4-25', '2ti1-7', 'psa119-9', 'heb12-1', 'rom6-14', 'gal6-9', 'tit2-11', '2co12-9', 'pro25-28', '1co9-25', '1th4-3', 'psa46-1', 'jas1-14', 'heb4-15', '1co16-13', 'rom6-12'],
    urge: ['1co10-13', 'jas4-7', 'mat26-41', 'php4-13', '2ti2-22', 'psa119-11', 'job31-1', 'isa41-10', 'heb4-15', 'rom13-14', 'gal5-16', 'psa46-1', '1co6-18', 'psa51-10', '2co12-9', 'eph6-10'],
    slip: ['pro24-16', 'mic7-8', '1jn1-9', 'lam3-22', 'rom8-1', 'psa103-12', 'php3-13', 'psa37-24', 'pro28-13', 'psa51-12']
  };

  /* the seven, in the order of the tradition; each with its opposite virtue */
  var SINS = [
    { id: 'pride', name: 'Pride', virtue: 'Humility', line: 'Thinking you are better than others, or needing to look better than them.',
      tells: ['You must be right, and you hate to be corrected.', 'You do not ask for help or advice.', 'You look down on people, or brag to be seen.'],
      weapons: ['Ask someone for advice today, and really listen.', 'Give credit to someone else, out loud.', 'Do one small job that nobody will ever see.'],
      verses: ['pro16-18', 'jas4-6', '1pe5-6', 'php2-3', 'luk14-11', 'mic6-8', 'pro11-2'] },
    { id: 'greed', name: 'Greed', virtue: 'Generosity', line: 'Always wanting more, and holding tight to what you have.',
      tells: ['You buy things to feel better.', '"Enough" never feels like enough.', 'It is hard to share, give or lend.'],
      weapons: ['Give something away today: money, time or a meal.', 'Wait 24 hours before buying anything you do not need.', 'Say thank you for what you already have.'],
      verses: ['1ti6-10', 'luk12-15', 'heb13-5', 'mat6-19', 'act20-35', 'ecc5-10', '1ti6-6'] },
    { id: 'lust', name: 'Lust', virtue: 'Purity', line: 'Using your eyes, mind or body for pleasure that treats people like things.',
      tells: ['You look at what you know you should not.', 'Porn, fantasy, or scrolling to feel something.', 'You are alone with a screen late at night.'],
      weapons: ['Guard your eyes: look away at once, do not wait.', 'Phone out of the bedroom and the bathroom.', 'When the urge comes, press the urge button and move.'],
      verses: ['job31-1', 'mat5-28', '1co6-18', '1co6-19', '2ti2-22', 'psa51-10', 'pro4-23', 'rom13-14'] },
    { id: 'envy', name: 'Envy', virtue: 'Kindness', line: 'Feeling bad because someone else has what you want.',
      tells: ['You compare your life to other people\'s posts.', 'You feel small when a friend wins.', 'You think or speak badly of people who are doing well.'],
      weapons: ['Congratulate someone who has what you want.', 'Write down three things you are thankful for.', 'Mute the accounts that make you compare.'],
      verses: ['pro14-30', 'jas3-16', 'gal5-26', 'rom12-15', '1co13-4', 'psa37-1', 'pro23-17'] },
    { id: 'gluttony', name: 'Gluttony', virtue: 'Self-control', line: 'Taking more than you need: food, drink or comfort.',
      tells: ['You eat past full.', 'You eat or drink because you are bored or stressed.', 'You cannot stop at one.'],
      weapons: ['Stop at enough: leave the last bite.', 'Drink water first, then wait ten minutes.', 'Plan your meals, so you do not choose when you are hungry.'],
      verses: ['pro23-20', '1co10-31', '1co6-12', 'pro25-16', '1co9-25', 'gal5-22'] },
    { id: 'wrath', name: 'Wrath', virtue: 'Patience', line: 'Anger that you feed, until it spills onto other people.',
      tells: ['You snap at people, or raise your voice.', 'You hold a grudge and replay it in your head.', 'You plan what you would say or do back.'],
      weapons: ['Take ten slow breaths before you answer.', 'Step away, and talk when you are calm.', 'Pray for the person who made you angry.'],
      verses: ['jas1-19', 'eph4-26', 'pro15-1', 'pro16-32', 'pro29-11', 'rom12-21', 'ecc7-9', 'pro14-29'] },
    { id: 'sloth', name: 'Sloth', virtue: 'Diligence', line: 'Putting off what matters, and drifting through your day.',
      tells: ['You delay the hard task again and again.', 'Hours go to the phone and nothing gets built.', 'You rest when you should work, and sleep in.'],
      weapons: ['Do the hardest task first, for 25 minutes.', 'Phone in another room while you work.', 'Finish one thing today that you have been avoiding.'],
      verses: ['pro6-6', 'pro6-9', 'col3-23', 'ecc9-10', 'rom12-11', 'pro13-4', 'pro12-24', 'eph5-15'] }
  ];

  /* what was behind a slip (one tap, optional) */
  var TRIG = ['Bored', 'Stressed', 'Lonely', 'Tired', 'Late at night', 'Phone in bed', 'Angry', 'Other'];

  /* the urge screen: do these, in this order, and wait */
  var STEPS = [
    'Put the phone down, or leave the room you are in.',
    'Cold water on your face, or 20 push-ups.',
    'Pray, even one sentence: "Lord, help me. I need You right now."',
    'Message a friend, or do something with your hands: walk, wash dishes, clean.',
    'Wait. An urge rises and fades in about 10 to 20 minutes.'
  ];

  /* the armour of God (Ephesians 6:11-18, King James Version): one piece for each stretch of days held. "Days held" is every clean day added up, so a fall
     never takes a piece away. The days are the same as the milestones in battle.js (1, 3, 7, 14, 30, 60, 90). */
  var ARMOR = [
    { id: 'belt', name: 'Belt of truth', day: 1, ref: 'Ephesians 6:14', t: 'Stand therefore, having your loins girt about with truth', use: 'Be honest with God and with yourself about where you are weak.' },
    { id: 'plate', name: 'Breastplate of righteousness', day: 3, ref: 'Ephesians 6:14', t: 'and having on the breastplate of righteousness', use: 'Guard your heart. Decide what is right before the moment comes.' },
    { id: 'shoes', name: 'Shoes of peace', day: 7, ref: 'Ephesians 6:15', t: 'And your feet shod with the preparation of the gospel of peace', use: 'Be ready to move: leave the room, walk, go to people.' },
    { id: 'shield', name: 'Shield of faith', day: 14, ref: 'Ephesians 6:16', t: 'Above all, taking the shield of faith, wherewith ye shall be able to quench all the fiery darts of the wicked', use: 'When a thought flies at you, hold up the shield. You can say no.' },
    { id: 'helmet', name: 'Helmet of salvation', day: 30, ref: 'Ephesians 6:17', t: 'And take the helmet of salvation', use: 'Protect your mind. You are loved. You are not your worst day.' },
    { id: 'sword', name: 'Sword of the Spirit', day: 60, ref: 'Ephesians 6:17', t: 'and the sword of the Spirit, which is the word of God', use: 'Fight with the Word: say a verse out loud when the urge comes.' },
    { id: 'prayer', name: 'Prayer', day: 90, ref: 'Ephesians 6:18', t: 'Praying always with all prayer and supplication in the Spirit', use: 'Pray in short sentences all day long, not only when you are tempted.' }
  ];

  /* the pieces as small pictures in a 24 by 24 box: "b" is the shape (filled when the piece is earned), "d" the lines drawn on it (cut out of the solid shape) */
  var ICONS = {
    belt: { b: '<rect x="2.5" y="8.5" width="19" height="7" rx="1.8"/>', d: '<rect x="10" y="9.8" width="4" height="4.4" rx=".8"/><path d="M4.8 12h2.9M16.3 12h2.9"/>' },
    plate: { b: '<path d="M7 3.5Q12 8 17 3.5L20.2 6.2 17.9 12.2 19 20.5H5L6.1 12.2 3.8 6.2Z"/>', d: '<path d="M12 7.2v13"/><path d="M7.9 13.2c1.3.7 2.7 1 4.1 1s2.8-.3 4.1-1"/>' },
    shoes: { b: '<path d="M6.5 3.5h6v8.2l5.3 2.6c1.8.9 2.7 2 2.7 3.7v2h-14z"/>', d: '<path d="M6.5 16.5h14M9 7h3.5"/>' },
    shield: { b: '<path d="M12 2.8 19.8 5.8v5.6c0 4.7-3.2 8.2-7.8 10-4.6-1.8-7.8-5.3-7.8-10V5.8z"/>', d: '<path d="M12 7.5v9M8.2 11h7.6"/>' },
    helmet: { b: '<path d="M4 20v-8.5C4 7 7.4 3.6 12 3.6s8 3.4 8 7.9V20h-5.2v-4.4H9.2V20z"/>', d: '<path d="M8 11.2h8M12 3.6v4"/>' },
    sword: { b: '<path d="M12 2.2l1.5 10.6h-3z"/><rect x="6.2" y="12.8" width="11.6" height="2.4" rx="1.2"/><rect x="11" y="15.2" width="2" height="4.4" rx=".8"/><circle cx="12" cy="21" r="1.4"/>', d: '<path d="M12 5v6.2"/>' },
    prayer: { b: '<path d="M12.2 2.4c.5 3.4 4.8 5.6 4.8 10.6a5 5 0 0 1-10 0c0-2.3 1.1-3.8 2.2-5 .4 1.2 1 1.8 1.7 2 .1-2.6.4-5.2 1.3-7.6z"/>', d: '<path d="M12 12.4c-1.4 1.5-2.1 2.5-2.1 3.6a2.1 2.1 0 0 0 4.2 0c0-1.1-.7-2.1-2.1-3.6z"/>' }
  };

  var TEXT = {
    armor: 'Your armor is built from every clean day, added up. A fall never takes a piece away.',
    whyHint: 'Write one to three reasons in your own words. You will see them when you need them most.',
    person: 'One person you trust. On the urge screen you can call or message them with one tap.',
    why:'You are building the best version of yourself. Do not trade it for one minute.',
    welcome: 'Count your clean days, beat the urges, and fight the seven sins with the Word.',
    after: 'A fall is not the end. Get up, learn what led to it, and start again today.',
    made: 'You waited it out and the urge passed. That is a win. Keep going.',
    help: 'This is a tool, not a treatment. If it feels out of control, talk to someone you trust: a friend, your pastor, or a counsellor.'
  };

  return { TR: TR, VS: VS, POOL: POOL, SINS: SINS, TRIG: TRIG, STEPS: STEPS, ARMOR: ARMOR, ICONS: ICONS, TEXT: TEXT };
})();
