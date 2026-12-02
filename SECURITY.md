# Politique de sécurité — EDP Mobile

EDP Mobile est une version indépendante d'Ecole Directe Plus. Ce dépôt n'est
pas maintenu par l'équipe officielle d'Ecole Directe Plus : les failles d'EDP
Mobile se signalent ici, pas à cette équipe.

## Versions suivies

Seules la version en ligne (branche `main`, déployée sur www.edpmobile.fr) et
la dernière version de l'appli Android (onglet Releases) reçoivent des
correctifs.

## Signaler une faille

**Ne publie pas la faille dans un ticket public.**

Utilise le signalement privé de GitHub : onglet **Security** du dépôt →
**Report a vulnerability**. Décris le problème, les étapes pour le reproduire
et son impact, sans y joindre d'identifiants ni de données d'élèves.

N'essaie pas d'accéder au compte EcoleDirecte de quelqu'un d'autre pour
démontrer une faille : un compte de test ou le tien suffit.

## Données concernées

Ce que le serveur traite et conserve est décrit dans la politique de
confidentialité de l'appli (Paramètres → Mentions légales) et dans
`DEPLOIEMENT.md`. Les tests de sécurité du serveur se lancent avec
`npm test`.
