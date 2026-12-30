import json
from pathlib import Path
import unittest
from datetime import datetime
from unittest.mock import patch
import controlla
import pubblica

class Monitor(unittest.TestCase):
    def test_torvergata_classes(self):
        data = '''Articolo 2 – Posti disponibili
A034-SCIENZE E TECNOLOGIE
                                  25                    14            10                1
CHIMICHE
 BO16-LABORATORI SCIENZE E
 TECNOLOGIE INFORMATICHE              10                        5         4                 1
 Articolo 3 - Requisiti di ammissione PFI 60'''
        self.assertEqual(pubblica.torvergata_classes(data), {'A034':[25,14,10,1],'B016':[10,5,4,1]})
        with self.assertRaises(ValueError):
            pubblica.torvergata_classes(data.replace('25                    14','25                    13'))
    def test_deadlines_scoped(self):
        src = next(s for s in json.loads((controlla.ROOT/'fonti.json').read_text()) if s['nome'].startswith('Camerino'))
        terms = controlla.extract_terms(src,'utf-8',b'<p>30 e 60 CFU | riapertura delle candidature per i posti residui - scadenza 15 gennaio 2027</p><p>36 e 30 CFU di completamento | scadenza 29 gennaio 2027</p>')
        self.assertEqual(terms[0]['scadenza'],'2027-01-15')
        self.assertFalse(terms[0]['oraVerificata'])
        self.assertTrue(terms[2]['verificaSospesa'])
    def test_no_unknown_deadlines(self):
        src = next(s for s in json.loads((controlla.ROOT/'fonti.json').read_text()) if s['nome'].startswith('Foggia'))
        terms = controlla.extract_terms(src,'utf-8',b'dalle ore 12.00 del 21 dicembre 2026 fino alle ore 23:59 del 14 gennaio 2027')
        self.assertEqual(terms[0]['scadenza'],'2027-01-14T23:59:00+01:00')
        self.assertTrue(controlla.extract_terms(src,'utf-8',b'Bando a.a. 2026/2027')[0]['verificaSospesa'])
    def test_official_link_filter(self):
        source = {'nome':'Roma Tre test','url':'https://www.uniroma3.it/2026-27','settore':'ateneo','pagina_ciclo':True,'istituzione':'test'}
        state = {source['nome']:{'ultimoControlloRiuscito':'2026-12-30T12:00+01:00','links':{'https://www.uniroma3.it/proroga.pdf':'Proroga bando accesso','https://www.uniroma3.it/2025-26/bando.pdf':'Bando 60 CFU 2025-26','https://example.com/2026-27.pdf':'Bando PFI 2026/27'}}}
        notices = pubblica.official_notices([source],state)
        self.assertEqual(len(notices),2)
        self.assertEqual(next(n for n in notices if n['url'].endswith('proroga.pdf'))['categoria'],'Proroga / riapertura')
    def test_url_spaces(self):
        links=controlla.relevant_links({'settore':'ateneo'},'https://example.edu/','utf-8',b'<a href="/Bando PFI.pdf">Bando PFI</a>')
        self.assertEqual(list(links),['https://example.edu/Bando%20PFI.pdf'])

if __name__ == '__main__': unittest.main()
