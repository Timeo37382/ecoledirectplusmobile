import { useRef, useEffect, useContext, useState } from "react";
import { AppContext } from "../../../App";

import DropDownMenu from "../../generic/UserInputs/DropDownMenu";
import FileComponent from "../../generic/FileComponent";
import ContentLoader from "react-content-loader";
import CanardmanSleeping from "../../graphics/CanardmanSleeping";
import ConfusedCanardman from "../../graphics/ConfusedCanardman";

import "../Account/Account.css";
import "./Documents.css";

/**
 * Documents (route /app/:userId/documents) : factures, documents
 * administratifs, bulletins, vie scolaire, entreprise, par annee scolaire.
 * Auparavant dans l'onglet Compte (devenu Profil).
 */
export default function Documents({ fetchAdministrativeDocuments, isLoggedIn, activeAccount }) {
    const { actualDisplayTheme, accountsListState, useUserData, useUserSettings } = useContext(AppContext);

    const settings = useUserSettings();
    const userData = useUserData();

    const moduletype = accountsListState[activeAccount].accountType === "E" ? "DOCUMENTS_ELEVE" : "DOCUMENTS";
    const module = (accountsListState[activeAccount].modules || []).find(module => module.code === moduletype);
    const availableYearsArray = module?.params?.AnneeArchive ? module.params.AnneeArchive.split(",") : [];
    const lastYear = availableYearsArray.length > 0 ? availableYearsArray[availableYearsArray.length - 1] : `${new Date().getFullYear() - 1}-${new Date().getFullYear()}`;
    const [startYear, endYear] = lastYear.split('-').map(Number);
    const nextYear = `${endYear}-${endYear + 1}`;
    availableYearsArray.push(nextYear);

    const contentLoaderRandomValues = useRef({ documentsNumber: Array.from({ length: 3 }, (_) => Math.floor(Math.random() * 10) + 1), fileNameWidth: Array.from({ length: 10 }, (_) => Math.floor(Math.random() * 31) + 60 ) });

    const [isLoadingDocuments, setIsLoadingDocuments] = useState(true);

    useEffect(() => {
        document.title = "Documents • Ecole Directe Plus";
    }, []);

    const [oldCurrentYear, setOldCurrentYear] = useState('');

    const [selectedYear, setSelectedYear] = useState(settings.get("isSchoolYearEnabled") ? settings.get("schoolYear").join("-") : availableYearsArray[availableYearsArray.length - 1]);
    const [documents, setDocuments] = useState({ factures: [], notes: [], viescolaire: [], administratifs: [], entreprises: [] });

    // handle year change of dropdown
    function handleYearChange(year) {
        setOldCurrentYear(selectedYear);
        setSelectedYear(year);
        console.log("Selected year:", year);
    }

    // fetch documents on page load and year change
    useEffect(() => {
        if (isLoggedIn && selectedYear) {
            let data = userData.get("administrativeDocuments");
            if (data === undefined || oldCurrentYear !== selectedYear) {
                setOldCurrentYear(selectedYear);
                const fetchDocuments = async () => {
                    try {
                        setIsLoadingDocuments(true);
                        let selectedYearFetch = selectedYear === availableYearsArray[availableYearsArray.length - 1] ? '' : selectedYear;
                        await fetchAdministrativeDocuments(selectedYearFetch);
                    } catch (error) {
                        console.error("Error fetching documents:", error);
                    } finally {
                        setTimeout(() => {
                            setIsLoadingDocuments(false);
                        } , 0);
                    }
                };
                fetchDocuments();
            } else {
                setDocuments(data);
            }
        }
    }, [oldCurrentYear, selectedYear, isLoggedIn, userData.get("administrativeDocuments")]);

    return (
        <div id="documents-page">
            <div id="documents-box">
                <h1>Documents</h1>
                    <section className="frame" id="documents">
                        {module?.enable ? (
                            <>
                                <div className="frame-heading-container">
                                    <h2 className="frame-heading">Année scolaire</h2>
                                    {availableYearsArray.length > 1 ? (
                                        <DropDownMenu
                                            name="year-selector"
                                            options={availableYearsArray}
                                            displayedOptions={availableYearsArray.map(year => year)}
                                            selected={selectedYear}
                                            onChange={handleYearChange}
                                            className="year-selector"
                                        />
                                    ) : null
                                    }
                                </div>
                                <div className="documents-container" style={
                                    {
                                        //if isLoadingDocuments is true, set overflow to hidden to prevent scrolling
                                        overflow: isLoadingDocuments ? "hidden" : "auto"
                                    }
                                }>
                                    {isLoadingDocuments ? (
                                        <div>
                                            <div className="document-category">
                                                {Array.from({ length: 3 }).map((_, index) => (
                                                    <div style={{ padding: "15px" }}>
                                                        <h3 style={{ paddingBottom: "10px" }}>
                                                            <ContentLoader
                                                                animate={settings.get("displayMode") === "quality"}
                                                                speed={1}
                                                                backgroundColor={actualDisplayTheme === "dark" ? "#5b5abd" : "#9595cc"}
                                                                foregroundColor={actualDisplayTheme === "dark" ? "#494897" : "#b0b0f2"}
                                                                height="30"
                                                                style={{ width: "30%" }}
                                                            >
                                                                <rect x="0" y="0" rx="5" ry="5" width="100%" height="100%" />
                                                            </ContentLoader>
                                                        </h3>
                                                        {Array.from({ length: contentLoaderRandomValues.current.documentsNumber[index] }, (_, index) => (
                                                            <div className="file-box-loader " style={{ marginBottom: "10px" }}>
                                                                <ContentLoader
                                                                    animate={settings.get("displayMode") === "quality"}
                                                                    speed={1}
                                                                    backgroundColor={actualDisplayTheme === "dark" ? "#5b5abd" : "#9595cc"}
                                                                    foregroundColor={actualDisplayTheme === "dark" ? "#494897" : "#b0b0f2"}
                                                                    height="25"
                                                                    style={{ width: `${contentLoaderRandomValues.current.fileNameWidth[index]}%` }}
                                                                >
                                                                    <rect x="0" y="0" rx="5" ry="5" width="100%" height="100%" />
                                                                </ContentLoader>
                                                                <h2 className="file-date" style={{ display: "flex", alignItems: "center"}}>
                                                                    <ContentLoader
                                                                    animate={settings.get("displayMode") === "quality"}
                                                                    speed={1}
                                                                    backgroundColor={actualDisplayTheme === "dark" ? "#5b5abd" : "#9595cc"}
                                                                    foregroundColor={actualDisplayTheme === "dark" ? "#494897" : "#b0b0f2"}
                                                                    height="20"
                                                                    style={{ width: "100%" }}
                                                                >
                                                                    <rect x="0" y="0" rx="5" ry="5" width="100%" height="100%" />
                                                                </ContentLoader></h2>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ) :
                                        documents?.administratifs?.length === 0 &&
                                            documents?.notes?.length === 0 &&
                                            documents?.viescolaire?.length === 0 &&
                                            documents?.entreprises?.length === 0 &&
                                            documents?.factures?.length === 0
                                            // && documents?.inscriptionsReinscriptions?.length === 0
                                            ? (
                                                <div className="no-available-documents">
                                                    <CanardmanSleeping className="sleeping-logo" />
                                                    <span>Aucun document disponible</span>
                                                </div>
                                            ) : (
                                                <>
                                                    {/* {module.params.DocumentsInscriptionsReinscriptionsActif === "1" && documents?.inscriptionsReinscriptions?.length > 0 && (
                                                    <div className="document-category">
                                                        <h3>Inscriptions & Réinscriptions</h3>
                                                        {documents.inscriptionsReinscriptions.map(file => (
                                                            <div className="file-box">
                                                                <FileComponent key={file.id} file={file} />
                                                                <h2 className="file-date">{file.specialParams.date}</h2>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )} */}

                                                    {module?.params?.DocumentsFactureActif === "1" && documents?.factures?.length > 0 && (
                                                        <div className="document-category">
                                                            <h3>Factures</h3>
                                                            {documents.factures.map(file => (
                                                                <div className="file-box">
                                                                    <FileComponent key={file.id} file={file} />
                                                                    <h2 className="file-date">{file.specialParams.date}</h2>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {module?.params?.DocumentsAdministratifActif === "1" && documents?.administratifs?.length > 0 && (
                                                        <div className="document-category">
                                                            <h3>Documents administratifs</h3>
                                                            {documents.administratifs.map(file => (
                                                                <div className="file-box">
                                                                    <FileComponent key={file.id} file={file} />
                                                                    <h2 className="file-date">{file.specialParams.date}</h2>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {module?.params?.DocumentsNotesActif === "1" && documents?.notes?.length > 0 && (
                                                        <div className="document-category">
                                                            <h3>Notes</h3>
                                                            {documents.notes.map(file => (
                                                                <div className="file-box">
                                                                    <FileComponent key={file.id} file={file} />
                                                                    <h2 className="file-date">{file.specialParams.date}</h2>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {module?.params?.DocumentsVSActif === "1" && documents?.viescolaire?.length > 0 && (
                                                        <div className="document-category">
                                                            <h3>Vie scolaire</h3>
                                                            {documents.viescolaire.map(file => (
                                                                <div className="file-box">
                                                                    <FileComponent key={file.id} file={file} />
                                                                    <h2 className="file-date">{file.specialParams.date}</h2>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {module?.params?.DocumentsEntrepriseActif === "1" && documents?.entreprises?.length > 0 && (
                                                        <div className="document-category">
                                                            <h3>Documents entreprise</h3>
                                                            {documents.entreprises.map(file => (
                                                                <div className="file-box">
                                                                    <FileComponent key={file.id} file={file} />
                                                                    <h2 className="file-date">{file.specialParams.date}</h2>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                </div>
                            </>
                        ) : (

                            <div className="no-available-documents">
                                <span>Le module de documents n'est pas accessible</span>
                                <ConfusedCanardman className="sleeping-logo" />
                            </div>
                        )}
                    </section>
            </div>
        </div>
    );
}
