do $$
declare
  v_version uuid;
  v_q uuid;
  v_rubric_base text := 'Score this essay from 1 to 7. Priority order: (1) doctrinal alignment with Open Bible Churches, (2) the applicant''s ability to clearly articulate the belief, and (3) completion and responsiveness to the prompt. 7 = fully aligned, clearly articulated, and complete; 6 = aligned with only minor gaps; 5 = generally aligned with some ambiguity or incompleteness; 4 = mixed/partial alignment or a meaningful concern needing clarification; 3 = substantial doctrinal concern; 2 = major misalignment; 1 = clear contradiction of Open Bible doctrine or a non-answer. ';
begin
  insert into public.doctrine_assessment_versions(
    version_key,title,status,instructions,honor_statement,time_limit_minutes,allow_bible,
    objective_max_points,essay_max_points,total_max_points,scoring_policy,effective_at
  ) values (
    'open-bible-doctrine-4.0-v1','4.0 Doctrine Assessment','active',
    'This doctrine assessment verifies doctrinal alignment with Open Bible Churches. Complete 21 objective questions and one essay response in each of the 8 essay topics. Essay responses should be approximately one paragraph. The assessment is time-limited to three hours and will be submitted automatically when time expires.',
    'By beginning this assessment, I commit to take it alone, without assistance from another person; to use no resources except the Bible; and to protect the confidentiality of the assessment by not divulging its contents or sharing access to it.',
    180,true,67,56,123,'{"objective_method":"one_point_per_correct_selection","extra_selection_penalty":1,"floor_per_question":0,"essay_scale":"1_to_7","essay_priority":["doctrinal_alignment","articulation","completion"]}'::jsonb,now()
  ) returning id into v_version;

  -- 1 Biblical Inspiration
  insert into public.doctrine_questions(assessment_version_id,question_key,topic_key,topic_label,sort_order,question_type,prompt,expected_selection_count,selection_limit,max_points)
  values(v_version,'mcq_01','biblical_inspiration','Biblical Inspiration',1,'objective','Which ONE (1) statement best describes Open Bible''s view of the Bible''s inspiration?',1,1,1) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','The Holy Spirit dictated, and the author wrote.',1),
    (v_q,'B','The Holy Spirit inspired word choice as authors wrote in ways that reflected their respective personalities while revealing the heart and character of God.',2);
  insert into public.doctrine_scoring_keys(question_id,correct_option_keys,scoring_note) values(v_q,array['B'],'Open Bible view of biblical inspiration.');

  -- 2 Trinity
  insert into public.doctrine_questions values(default,v_version,'mcq_02','trinity','Trinity / Nature of God',2,'objective','Which TWO (2) of the following statements regarding the Trinity are biblical?',2,2,2,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','One God exists in three persons: God the Father, God the Son, and God the Holy Spirit.',1),
    (v_q,'B','God the Father, God the Son, and God the Holy Spirit are all eternal.',2),
    (v_q,'C','God acts as Father, Son, or Holy Spirit depending on what the situation requires.',3),
    (v_q,'D','The Son proceeds from and is subordinate to the Father, and the Holy Spirit proceeds from and is subordinate to the Son.',4);
  insert into public.doctrine_scoring_keys values(v_q,array['A','B'],'Open Bible Trinitarian alignment.',now(),now());

  -- 3 Angels and Demons
  insert into public.doctrine_questions values(default,v_version,'mcq_03','angels_demons','Angels and Demons',3,'objective','Which TWO (2) of the following statements are true about angels and demons?',2,2,2,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Angels and demons are eternal in the same way God is eternal (no beginning and no end).',1),
    (v_q,'B','Satan and a third of the angels in heaven rebelled against God and were cast out of heaven.',2),
    (v_q,'C','Real demons exist and at times torment, oppress, and possess human beings.',3);
  insert into public.doctrine_scoring_keys values(v_q,array['B','C'],'Open Bible teaching regarding angels and demons.',now(),now());

  -- 4 Fall
  insert into public.doctrine_questions values(default,v_version,'mcq_04','sin_fall','Sin and the Fall of Man',4,'objective','The consequences of sin and the results of the fall include which SIX (6) of the following?',6,6,6,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Humankind''s relationship and right standing with God is broken.',1),
    (v_q,'B','Humankind no longer has free will.',2),
    (v_q,'C','Physical death is part of humankind''s destiny.',3),
    (v_q,'D','Eternal death is a part of humankind''s destiny (without repentance).',4),
    (v_q,'E','God pronounced judgment upon Eve, stating that there would now be pain in childbirth.',5),
    (v_q,'F','God pronounced judgment on humankind. Humankind would now be living under a curse, the curse of physical and spiritual death.',6),
    (v_q,'G','God created hell prior to the fall only for the devil and his minions; He will not send people there.',7),
    (v_q,'H','Every person since Adam has been born with a sinful nature.',8);
  insert into public.doctrine_scoring_keys values(v_q,array['A','C','D','E','F','H'],'Consequences of the fall.',now(),now());

  -- 5 Original sin
  insert into public.doctrine_questions values(default,v_version,'mcq_05','sin_fall','Sin and the Fall of Man',5,'objective','Which ONE (1) statement best describes a biblical understanding of original sin?',1,1,1,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Adam and Eve''s first sin, eating from the forbidden tree.',1),
    (v_q,'B','The first sin each person commits that breaks his/her relationship with God.',2),
    (v_q,'C','The sinful nature with which each person since Adam has been born.',3),
    (v_q,'D','Adam and Eve''s first sin and the sinful nature with which each person since Adam has been born.',4);
  insert into public.doctrine_scoring_keys values(v_q,array['D'],'Original sin.',now(),now());

  -- 6 Depravity
  insert into public.doctrine_questions values(default,v_version,'mcq_06','sin_fall','Sin and the Fall of Man',6,'objective','Which FOUR (4) statements best describe a biblical understanding of depravity?',4,4,4,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Depravity means that humankind lost their right standing with God, the standing that was enjoyed before the fall.',1),
    (v_q,'B','Depravity means humankind''s sinful actions primarily originate from outward temptations being manifest then in their actions.',2),
    (v_q,'C','Depravity means that humankind exhibits a natural tendency towards evil.',3),
    (v_q,'D','Depravity means humankind no longer has the ability to do what is right.',4),
    (v_q,'E','All humankind is hopelessly born into sin and lost in sin, condemned both by the seed of sin with which they were born and by the sins they themselves committed.',5),
    (v_q,'F','Humankind needs salvation because their sinful natures and sinful acts cause separation between them and God. Their relationship with God is broken and in need of restoration.',6);
  insert into public.doctrine_scoring_keys values(v_q,array['A','C','E','F'],'Depravity.',now(),now());

  -- 7 Nature of Jesus
  insert into public.doctrine_questions values(default,v_version,'mcq_07','christology_atonement','Christology & Atonement',7,'objective','Which phrase best encapsulates the nature of Jesus?',1,1,1,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Son of God',1),(v_q,'B','Son of Man',2),(v_q,'C','Messiah',3),(v_q,'D','Fully God/Fully Man',4);
  insert into public.doctrine_scoring_keys values(v_q,array['D'],'Christology.',now(),now());

  -- 8 Atonement view
  insert into public.doctrine_questions values(default,v_version,'mcq_08','christology_atonement','Christology & Atonement',8,'objective','Which ONE (1) view below represents the most biblical view of atonement?',1,1,1,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Jesus died for all and His atonement is available to all who choose to receive the atonement He offers on their behalf.',1),
    (v_q,'B','Jesus died only for the elect, and His atonement is available only for the elect.',2),
    (v_q,'C','Jesus died for all, and all humankind''s sins will be atoned for. No one will be excluded.',3),
    (v_q,'D','Jesus died for all, and His atonement applies to all people, regardless of their response.',4);
  insert into public.doctrine_scoring_keys values(v_q,array['A'],'Atonement availability.',now(),now());

  -- 9 Atonement results
  insert into public.doctrine_questions values(default,v_version,'mcq_09','christology_atonement','Christology & Atonement',9,'objective','Check THREE (3) choices below that have been made possible through Jesus’ death on the cross and the atonement His death provides.',3,3,3,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Jesus paid and satisfied the penalty people deserve because of their sin.',1),
    (v_q,'B','All people are reconciled to God.',2),
    (v_q,'C','God made reconciliation available to all who would believe in His Son, Jesus.',3),
    (v_q,'D','All who repent of their sin and turn to God receive salvation and have their relationship with God restored.',4);
  insert into public.doctrine_scoring_keys values(v_q,array['A','C','D'],'Results of atonement.',now(),now());

  -- 10 Atonement understanding
  insert into public.doctrine_questions values(default,v_version,'mcq_10','christology_atonement','Christology & Atonement',10,'objective','Which TWO (2) of the following statements best represent a biblical understanding of the atonement?',2,2,2,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Jesus died on the cross for the sins of all humankind. Thus, all mankind will one day be saved.',1),
    (v_q,'B','Jesus died on the cross for the sins of all humankind, but only those who repent of their sin and confess Jesus as Savior and Lord will receive forgiveness from their sins.',2),
    (v_q,'C','Jesus died on the cross for the sins of all humankind, knowing that some would reject His sacrifice on their behalf. Their rejection of His sacrifice does not negate the fact that He died for them, but their rejection does make the salvific effects of that sacrifice null and void for their lives. In other words, Jesus made provision for the salvation of all people, knowing that some would take advantage of that provision and others would not.',3),
    (v_q,'D','Jesus did not die for the sins of the whole world, but for the elect only. Though His sacrifice was sufficient for all, it was not efficacious, or completely effective, for all. Thus, Jesus bore only the sins of the elect.',4);
  insert into public.doctrine_scoring_keys values(v_q,array['B','C'],'Atonement extent and reception.',now(),now());

  -- 11 Saved from sin
  insert into public.doctrine_questions values(default,v_version,'mcq_11','salvation','Soteriology / Salvation',11,'objective','Which THREE (3) statements best explain being "saved from sin"?',3,3,3,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Disciples of Jesus no longer must pay the eternal penalty for their sins because Jesus paid that penalty for them through His atoning death on the cross.',1),
    (v_q,'B','Disciples of Jesus no longer sin.',2),
    (v_q,'C','Disciples of Jesus no longer fear eternal death and separation from God.',3),
    (v_q,'D','Disciples of Jesus no longer have any obligation to their former sinful nature.',4);
  insert into public.doctrine_scoring_keys values(v_q,array['A','C','D'],'Saved from sin.',now(),now());

  -- 12 Salvation
  insert into public.doctrine_questions values(default,v_version,'mcq_12','salvation','Soteriology / Salvation',12,'objective','Which SEVEN (7) statements best represent a biblical understanding of salvation?',7,7,7,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','God calls all to salvation through His son, Jesus Christ, but people choose for themselves whether they will receive that salvation.',1),
    (v_q,'B','God calls His elect to salvation with a grace they cannot resist. They cannot help but respond positively to His call to salvation.',2),
    (v_q,'C','Salvation is absolutely secure and cannot be lost. Once people are saved, they will remain saved regardless of how they choose to live their lives after salvation.',3),
    (v_q,'D','Salvation comes by God''s grace when people put their faith in Christ alone, confessing Him as their Savior and Lord.',4),
    (v_q,'E','While salvation is not contingent upon people''s works, repentance from sin, faith in Christ, and a confession of Jesus as Savior and Lord are conditions for receiving salvation.',5),
    (v_q,'F','Jesus is the only way of salvation.',6),
    (v_q,'G','People receive salvation by confessing their sin to God, repenting from their sin, and surrendering their lives to Jesus Christ.',7),
    (v_q,'H','Salvation delivers people from sin and all its consequences.',8),
    (v_q,'I','Salvation rescues those who profess faith in Jesus from the eternal consequences of sin, but not necessarily the temporal consequences of their sins.',9),
    (v_q,'J','Disciples of Jesus identify with Christ in His death to sin, His resurrection to new life, and His ascension to sit with Christ at the right hand of God.',10);
  insert into public.doctrine_scoring_keys values(v_q,array['A','D','E','F','G','I','J'],'Current 4.0 answer key.',now(),now());

  -- 13 Sanctification
  insert into public.doctrine_questions values(default,v_version,'mcq_13','sanctification','Sanctification',13,'objective','Which FOUR (4) of the following statements best represent a biblical understanding of sanctification?',4,4,4,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','At salvation, righteousness is imputed to believers by God. Believers are made positionally righteous before God, no longer viewed in light of their sin but in light of their righteousness in Christ. They stand before Him positionally as completely holy and sanctified.',1),
    (v_q,'B','Just as salvation is by God''s grace, sanctification is likewise an act of God''s grace.',2),
    (v_q,'C','Sanctification describes the human effort of believers to become more like Jesus, living godly lives before others.',3),
    (v_q,'D','Sanctification describes the work of God in the lives of believers, a work that is prompted and hastened by disciples who walk in obedience and surrender to the Holy Spirit.',4),
    (v_q,'E','Disciples of Jesus will have a sinful nature that causes them to sin.',5),
    (v_q,'F','While disciples of Jesus may never attain sinless perfection in this life, their new spiritual state as regenerated, born again believers means they are truly able (by the power of the Holy Spirit) not to sin.',6);
  insert into public.doctrine_scoring_keys values(v_q,array['A','B','D','F'],'Sanctification.',now(),now());

  -- 14 Universal church characteristics
  insert into public.doctrine_questions values(default,v_version,'mcq_14','church','Ecclesiology / The Church',14,'objective','Open Bible believes in the universality of the Church. The universal Church is characterized by... (Select TWO (2).)',2,2,2,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Multi-ethnic diversity.',1),(v_q,'B','Geographical barriers transcended.',2),(v_q,'C','Complete doctrinal agreement.',3);
  insert into public.doctrine_scoring_keys values(v_q,array['A','B'],'Universal Church.',now(),now());

  -- 15 Universal church nature
  insert into public.doctrine_questions values(default,v_version,'mcq_15','church','Ecclesiology / The Church',15,'objective','The universal Church... (Select THREE (3).)',3,3,3,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Includes all local churches that profess Jesus as the only way of salvation.',1),
    (v_q,'B','Transcends time by including all believers, past and present, "dead" or alive.',2),
    (v_q,'C','Values ecumenical pursuits that attempt to unify doctrine, bring Christians together, and merge local churches under one organizational structure.',3),
    (v_q,'D','Collectively practices worship of God, teaching of the Word, fellowship with and care for one another, and evangelism through varied expressions.',4);
  insert into public.doctrine_scoring_keys values(v_q,array['A','B','D'],'Universal Church.',now(),now());

  -- 16 Unity
  insert into public.doctrine_questions values(default,v_version,'mcq_16','church','Ecclesiology / The Church',16,'objective','Of the following facets of unity (when speaking of the universal Church), which THREE (3) are supported by Open Bible Churches?',3,3,3,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Complete doctrinal agreement',1),
    (v_q,'B','Spiritually unified under the lordship of Jesus Christ',2),
    (v_q,'C','Expressions of spiritual unity and fellowship locally (where local churches in a community collaborate on ministry efforts in that community)',3),
    (v_q,'D','Participation in councils or associations where members focus on fellowship and partnership in ministry while respecting denominational identities and other convictions where they may differ',4);
  insert into public.doctrine_scoring_keys values(v_q,array['B','C','D'],'Unity in the universal Church.',now(),now());

  -- 17 Mission
  insert into public.doctrine_questions values(default,v_version,'mcq_17','church','Ecclesiology / The Church',17,'objective','Open Bible believes the Church’s biblical mission includes which of the following aspects, and that local churches must have each aspect operational to truly function as a church. (Check all that apply.)',3,3,3,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Loving God passionately, and helping disciples of Jesus express this love to God individually and corporately',1),
    (v_q,'B','Living in community with other believers, enjoying family-like fellowship and caring for one another',2),
    (v_q,'C','Intentionally living out and sharing the gospel message in the world',3);
  insert into public.doctrine_scoring_keys values(v_q,array['A','B','C'],'Church mission.',now(),now());

  -- 18 Polity
  insert into public.doctrine_questions values(default,v_version,'mcq_18','church','Ecclesiology / The Church',18,'objective','With respect to church polity, most Open Bible churches have governmental structures that fall into which of the following TWO (2) categories, or a blend of which TWO (2) categories?',2,2,2,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Apostolic',1),(v_q,'B','Episcopal',2),(v_q,'C','Presbyterian',3),(v_q,'D','Congregational',4),(v_q,'E','Non-governmental',5);
  insert into public.doctrine_scoring_keys values(v_q,array['C','D'],'Open Bible church polity.',now(),now());

  -- 19 Ordinances
  insert into public.doctrine_questions values(default,v_version,'mcq_19','ordinances','Water Baptism & The Lord''s Supper',19,'objective','Which SIX (6) of the following statements best represent a biblical understanding of water baptism and the Lord’s Supper?',6,6,6,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Water baptism is required for salvation.',1),
    (v_q,'B','Water baptism is an outward sign of an inward grace signifying a new believer''s identification with Christ in His death to sin and resurrection to new life.',2),
    (v_q,'C','Water baptism by immersion is required for salvation.',3),
    (v_q,'D','Water baptism is an ordinance, an act we do because Jesus commanded it.',4),
    (v_q,'E','Water baptism is reserved for believers who have made a profession of faith in Jesus Christ.',5),
    (v_q,'F','Water baptism is meant to be a public declaration of one''s faith in Jesus Christ and serves as a type of initiation into the body of Christ.',6),
    (v_q,'G','The Lord''s Supper celebrates the inauguration of the New Covenant established and sealed by the shed blood of Jesus Christ.',7),
    (v_q,'H','In the Lord''s Supper, the bread represents the broken body of Jesus Christ, and the juice represents the blood of Jesus.',8),
    (v_q,'I','In the Lord''s Supper, the elements become the real body and blood of Jesus Christ.',9),
    (v_q,'J','The Lord''s Supper is an ordinance, an act we do because Jesus commanded it as a requirement of salvation.',10);
  insert into public.doctrine_scoring_keys values(v_q,array['B','D','E','F','G','H'],'Water baptism and the Lord''s Supper.',now(),now());

  -- 20 Spirit baptism
  insert into public.doctrine_questions values(default,v_version,'mcq_20','spirit_gifts','Spirit Baptism & Spiritual Gifts',20,'objective','Which FIVE (5) of the following statements best represent a biblical understanding of Spirit baptism and spiritual gifts?',5,5,5,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Spirit baptism is generally a second experience subsequent to salvation in which a disciple of Jesus is filled with the Holy Spirit for the purpose of witness and ministry.',1),
    (v_q,'B','Spirit baptism was an experience common to New Testament believers as recorded in the book of Acts.',2),
    (v_q,'C','All spiritual gifts that functioned in the New Testament church still function today by the power of the same Holy Spirit.',3),
    (v_q,'D','All spiritual gifts (such as those mentioned in Romans 12) still operate today. Sign gifts (like those listed in 1 Corinthians 12) were solely for helping the early church get started.',4),
    (v_q,'E','Biblically, there is a difference between the gift of tongues used in a public service and the gift of tongues used as a private prayer language.',5),
    (v_q,'F','The exercise of all spiritual gifts should be a normal part of church life.',6);
  insert into public.doctrine_scoring_keys values(v_q,array['A','B','C','E','F'],'Spirit baptism and spiritual gifts.',now(),now());

  -- 21 End times
  insert into public.doctrine_questions values(default,v_version,'mcq_21','eschatology','Eschatology / End Times / Life After Death',21,'objective','Which SIX (6) of the following statements best represent a biblical understanding of the end times and life after death?',6,6,6,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Jesus'' second coming will be physical, personal, visible, and triumphant.',1),
    (v_q,'B','Jesus'' second coming is imminent and could happen at any time.',2),
    (v_q,'C','Only those who profess Jesus as Savior and Lord will be admitted into heaven for eternity upon the death of their earthly bodies or when Jesus returns.',3),
    (v_q,'D','Those who do not profess Jesus as Savior and Lord before the death of their earthly bodies or before Jesus'' return will spend eternity apart from God in a literal place called hell.',4),
    (v_q,'E','Hell is a literal place, characterized by eternal suffering and torment.',5),
    (v_q,'F','Hell is not a literal place, but a metaphor for eternal separation from God.',6),
    (v_q,'G','Those who do not profess Jesus as Savior and Lord before the death of their earthly bodies or before Jesus'' return will not spend eternity in a literal place called hell but will simply cease to exist.',7),
    (v_q,'H','Ultimately, all people will be saved.',8),
    (v_q,'I','At the final judgment, those who did not follow Jesus will be punished for a time, after which they will receive their salvation. There is no eternal punishment.',9),
    (v_q,'J','At the culmination of all things, when Jesus returns, disciples of Jesus will receive new "resurrected, incorruptible" physical bodies.',10);
  insert into public.doctrine_scoring_keys values(v_q,array['A','B','C','D','E','J'],'End times and life after death.',now(),now());

  -- Essay 1 Biblical Inspiration
  insert into public.doctrine_questions values(default,v_version,'essay_01','biblical_inspiration','Biblical Inspiration',22,'essay','Choose ONE essay option and respond in approximately one paragraph.',null,1,7,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','What do you think about trends to interpret the Bible in light of present-day culture? To what extent are biblical mandates absolute and binding upon disciples of Jesus today?',1),
    (v_q,'B','Describe what contextualization means/looks like to you. What safeguards do you employ to contextualize the Bible’s message without compromising its inspiration and authority in our lives?',2);
  insert into public.doctrine_essay_rubrics values
    (v_q,'A',v_rubric_base || 'Topic guidance: Look for discussion about the relevancy of scriptural teaching to present-day culture and what, if anything, mandates that biblical teaching is followed in an absolute sense.',1,now(),now()),
    (v_q,'B',v_rubric_base || 'Topic guidance: Look for ways the applicant applies scriptural teaching to present-day life and the safeguards used to contextualize without compromising biblical inspiration and authority.',1,now(),now());

  -- Essay 2 Trinity
  insert into public.doctrine_questions values(default,v_version,'essay_02','trinity','Trinity / Nature of God',23,'essay','Respond in approximately one paragraph.',null,1,7,now()) returning id into v_q;
  insert into public.doctrine_question_options values(default,v_q,'A','Explain what you believe to be true about God’s sovereignty and man’s free will. What do you consider to be a biblical understanding of these two concepts?',1,now());
  insert into public.doctrine_essay_rubrics values(v_q,'A',v_rubric_base || 'Topic guidance: Look for thoughtful discussion comparing God’s sovereignty and humanity’s free will.',1,now(),now());

  -- Essay 3 Angels and Demons
  insert into public.doctrine_questions values(default,v_version,'essay_03','angels_demons','Angels and Demons',24,'essay','Respond in approximately one paragraph.',null,1,7,now()) returning id into v_q;
  insert into public.doctrine_question_options values(default,v_q,'A','Describe what you think about deliverance ministry and counseling ministry in the local church. To what extent (if any) are they both needed? How could they work together? How could we know which of them is needed?',1,now());
  insert into public.doctrine_essay_rubrics values(v_q,'A',v_rubric_base || 'Topic guidance: Look for discussion evaluating the importance of both deliverance and counseling in the local church. Applicants may hold a preference, but should address each area.',1,now(),now());

  -- Essay 4 Christology/Atonement
  insert into public.doctrine_questions values(default,v_version,'essay_04','christology_atonement','Christology & Atonement',25,'essay','Respond in approximately one paragraph.',null,1,7,now()) returning id into v_q;
  insert into public.doctrine_question_options values(default,v_q,'A','What are two erroneous views on the doctrine of atonement? Explain why these views are not doctrinally sound.',1,now());
  insert into public.doctrine_essay_rubrics values(v_q,'A',v_rubric_base || 'Topic guidance: The applicant should be able to identify universalism and limited atonement as erroneous views in Open Bible doctrine and explain why they are not doctrinally sound.',1,now(),now());

  -- Essay 5 Church
  insert into public.doctrine_questions values(default,v_version,'essay_05','church','Ecclesiology / The Church',26,'essay','Choose ONE essay option and respond in approximately one paragraph.',null,1,7,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','Describe your preferred form of church polity and explain the reason for your choice. What does healthy church polity look like to you?',1),
    (v_q,'B','In one paragraph, write what place you believe tithes and offerings above the tithe should have in the lives of present-day, New Testament believers.',2);
  insert into public.doctrine_essay_rubrics values
    (v_q,'A',v_rubric_base || 'Topic guidance: Look for the applicant’s choice in local church polity structure, a reasoned explanation, and a healthy understanding of church governance. Several polity choices may be acceptable.',1,now(),now()),
    (v_q,'B',v_rubric_base || 'Topic guidance: Look for biblical teaching on both tithes and offerings and how the applicant differentiates between the two.',1,now(),now());

  -- Essay 6 Spirit
  insert into public.doctrine_questions values(default,v_version,'essay_06','spirit_gifts','Spirit Baptism & Spiritual Gifts',27,'essay','Choose ONE essay option and respond in approximately one paragraph.',null,1,7,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','What place do you believe manifestation/sign gifts of the Holy Spirit should have in our public worship services? Explain.',1),
    (v_q,'B','Describe your beliefs about the gift of tongues and tongues as a prayer language. Are public tongues and private tongues different? Explain. Do you believe all believers can receive a prayer language? Why or why not? What role does a prayer language play in your life?',2);
  insert into public.doctrine_essay_rubrics values
    (v_q,'A',v_rubric_base || 'Topic guidance: Look for how the applicant values and understands the gifts of the Spirit in public worship.',1,now(),now()),
    (v_q,'B',v_rubric_base || 'Topic guidance: Look for the applicant’s understanding and personal experience with prayer language, the distinction between public and private tongues, and whether all believers may receive this gift.',1,now(),now());

  -- Essay 7 Healing
  insert into public.doctrine_questions values(default,v_version,'essay_07','healing','Divine Healing',28,'essay','Choose ONE essay option and respond in approximately one paragraph.',null,1,7,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','How do you respond to a person who has questions about why they are not being healed by God after much prayer?',1),
    (v_q,'B','If you were to preach a message on healing, what would be your 5-7 main points of the message?',2);
  insert into public.doctrine_essay_rubrics values
    (v_q,'A',v_rubric_base || 'Topic guidance: Look for careful, mature consideration rather than shallow opinions, with confidence in God’s sovereignty and final word in healing.',1,now(),now()),
    (v_q,'B',v_rubric_base || 'Topic guidance: Look for an organized biblical approach to preaching or teaching on healing, preferably supported by Scripture.',1,now(),now());

  -- Essay 8 End Times
  insert into public.doctrine_questions values(default,v_version,'essay_08','eschatology','Eschatology / End Times / Life After Death',29,'essay','Choose ONE essay option and respond in approximately one paragraph.',null,1,7,now()) returning id into v_q;
  insert into public.doctrine_question_options(question_id,option_key,option_text,sort_order) values
    (v_q,'A','What role do you believe preaching about the end times should have in your ministry? Explain.',1),
    (v_q,'B','Summarize your eschatology (theology of end times) in one paragraph, identifying what you consider to be the most important high points.',2),
    (v_q,'C','Share what you believe to be a biblical understanding of Hell. What is it? Who is it for? Is it a literal place? Etc.',3);
  insert into public.doctrine_essay_rubrics values
    (v_q,'A',v_rubric_base || 'Topic guidance: Look for the value the applicant places on preaching and teaching about the end times.',1,now(),now()),
    (v_q,'B',v_rubric_base || 'Topic guidance: Look for how the applicant prioritizes end-times events and whether scriptural evidence supports the view.',1,now(),now()),
    (v_q,'C',v_rubric_base || 'Topic guidance: Look for the applicant’s understanding of eternal judgment, whether hell is literal, and how the answer relates to rejection of God’s provision for salvation.',1,now(),now());

  insert into public.doctrine_score_policies(credential_type_id,assessment_version_id,minimum_percent,minimum_points,policy_label)
  select ct.id,v_version,ct.doctrine_pass_percent,null,
    case when ct.doctrine_pass_percent is null then 'No automatic doctrine threshold configured — RED/manual review required'
         else 'Minimum ' || trim(to_char(ct.doctrine_pass_percent,'FM999990.##')) || '% doctrine assessment score' end
  from public.credential_types ct where ct.is_active;
end $$;