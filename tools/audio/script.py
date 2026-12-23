"""Every spoken line in Hell House.

id: (voice, effect, subtitle speaker, text)
The subtitles in src/lines.blood are generated from this table, so the two can't drift apart.
Speaker "" hides the name: the player shouldn't know who is talking.
"""
LINES = {
 # prologue
 "p_nora":     ("nora",  "phone",  "NORA",  "Ellis? ... I'm still hiding. ... You stopped counting."),
 "p_ellis1":   ("ellis", "dry",    "ELLIS", "My sister disappeared in this house when I was nine. We were playing hide and seek. I counted to forty... and then I stopped."),
 "p_ellis2":   ("ellis", "dry",    "ELLIS", "Last night, the telephone rang. It was Nora. And she still sounded seven years old."),
 # act one
 "e_door":     ("ellis", "dry",    "ELLIS", "It was open. It was wide open when I got here."),
 "e_nokey":    ("ellis", "dry",    "ELLIS", "There's no keyhole on this side. I don't think there ever was."),
 "e_torch":    ("ellis", "dry",    "ELLIS", "Dad always kept a torch by the stairs. For when the lights went. The lights always went."),
 "e_phone":    ("ellis", "dry",    "ELLIS", "That's the study. That line was cut off thirty years ago."),
 "tape1":      ("father","tape",   "DR. MARROW, TAPE ONE", "Tape one. October the ninth. The house has begun to use our voices. It has none of its own, you see. It borrows. This morning I heard my wife call to me from the cellar. She was standing beside me at the time."),
 "ph_nora1":   ("nora",  "phone",  "NORA",  "You came back. Come upstairs, Ellis. I found the best hiding place."),
 "ph_hush1":   ("hush",  "phone",  "",      "Say something. Say anything."),
 "e_hello":    ("ellis", "dry",    "ELLIS", "Hello? ... Nora?"),
 "h_hello":    ("ellis", "borrowed","",     "Hello? ... Nora?"),
 "h_rude":     ("hush",  "near",   "",      "I know you can hear it ringing."),
 "n_up":       ("nora",  "far",    "NORA",  "Ellis! Up here!"),
 # upstairs
 "n_locked":   ("nora",  "door",   "NORA",  "You can't come in until you finish. Thirty-eight. Thirty-nine. Forty."),
 "e_locked":   ("ellis", "dry",    "ELLIS", "It's locked. Mum used to keep the key by her bed."),
 "tape2":      ("father","tape",   "DR. MARROW, TAPE TWO", "Tape two. There is one rule. Do not answer it. Every word you give it, it keeps. Last night it called me father, and I said yes. Now it knows how I say yes."),
 "l_mother":   ("mother","letter", "MOTHER", "I sit at the top of the cellar stairs, and I sing to him, and he sings back. Tobias says that is not our child. But a mother knows her baby's voice."),
 "m_hum":      ("mother","far",    "MOTHER", "Hush, my darling. Don't you cry. Mother is only just outside."),
 "e_bed":      ("ellis", "dry",    "ELLIS", "There was someone in that bed."),
 "e_mirror":   ("ellis", "dry",    "ELLIS", "That isn't right. ... Where am I?"),
 "tape3":      ("father","tape",   "DR. MARROW, TAPE THREE", "Tape three. Nora won't come out of her room. She says he is still counting. She hears him in the pipes. Thirty-eight, thirty-nine, forty. And then he starts again."),
 "e_drawing":  ("ellis", "dry",    "ELLIS", "She drew all of us. Mum. Dad. Herself. ... Who's that, scribbled out?"),
 "e_hide":     ("ellis", "whisper","ELLIS", "Something's on the stairs. Hide."),
 "h_borrow1":  ("ellis", "borrowed","",     "Nora? It's me. It's Ellis. You can come out now."),
 "h_borrow2":  ("mother","borrowed","",     "There's nobody in the wardrobe, darling. Is there?"),
 "h_borrow3":  ("father","borrowed","",     "Come out, boy. Let me look at you."),
 "e_cellarkey":("ellis", "dry",    "ELLIS", "The cellar key. In her music box. She hid it from someone."),
 # the thing, hunting
 "h_hunt1":    ("hush",  "near",   "",      "Warmer."),
 "h_hunt2":    ("hush",  "near",   "",      "I hear you breathing."),
 "h_hunt3":    ("ellis", "borrowed","",     "Something's on the stairs. Hide."),
 "h_hunt4":    ("nora",  "borrowed","",     "Ready or not."),
 "h_found":    ("hush",  "near",   "",      "Found you."),
 "h_back":     ("hush",  "near",   "",      "You looked away. I didn't."),
 "h_lost":     ("nora",  "borrowed","",     "You're no good at this game, Ellis."),
 "h_name":     ("mother","near",   "",      "Ellis."),
 # the boy in the pipes
 "count":      ("boy",   "pipes",  "",      "Thirty-one. ... Thirty-two. ... Thirty-three. ... Thirty-four. ... Thirty-five. ... Thirty-six. ... Thirty-seven. ... Thirty-eight. ... Thirty-nine. ... Forty."),
 "count_one":  ("boy",   "pipes",  "",      "One. ... Two. ... Three. ... Four. ... Five."),
 # the cellar
 "e_cellar":   ("ellis", "dry",    "ELLIS", "I don't remember it being this deep."),
 "e_tally":    ("ellis", "dry",    "ELLIS", "Forty. Forty. Forty. Somebody's been counting to forty. Over and over."),
 "tape4":      ("father","tape",   "DR. MARROW, TAPE FOUR", "Tape four. It has been eleven days. Nora came home. Do you understand me? She came home the same night. She got tired of waiting to be found. It was Ellis who went down into the cellar to look for her."),
 "e_no":       ("ellis", "dry",    "ELLIS", "No. No, I drove here. I drove here tonight, from... from..."),
 "h_car":      ("ellis", "borrowed","",     "What colour was the car, Ellis?"),
 "na_hello":   ("nora_adult","phone","NORA", "Hello? ... Who is this?"),
 "na_stop":    ("nora_adult","phone","NORA", "Please. You have to stop calling here. My brother has been dead for thirty years."),
 # refusing
 "h_plead1":   ("mother","near",   "",      "Say hello to your sister, darling."),
 "h_plead2":   ("father","near",   "",      "Speak up, boy."),
 "h_plead3":   ("ellis", "borrowed","",     "Just one word. You must be so tired of counting."),
 "na_ellis":   ("nora_adult","phone","NORA", "Ellis? ... If that's you... I wasn't hiding any more. I came out. I looked for you. I looked everywhere."),
 "na_count":   ("nora_adult","phone","NORA", "Ninety-eight. ... Ninety-nine. ... One hundred. ... Ready or not, Ellis. You can come out now."),
 # answering
 "b_nora":     ("boy",   "dry",    "ELLIS", "Nora? ... I'm still hiding. ... You stopped counting."),
 "na_oh":      ("nora_adult","phone","NORA", "Ellis? ... Oh my God. ... Ellis, where are you?"),
 "h_thanks":   ("hush",  "near",   "",      "Thank you. I didn't have that one."),
 # you left the tab
 "h_return":   ("hush",  "near",   "",      "Where did you go?"),
 # website
 "site":       ("hush",  "near",   "",      "Don't answer it."),
}
