import React, { JSX, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "react-bootstrap";
import { DataTable, DataTableHandle, DataTableProps } from "./DataTable";
import { TableColumn, tableColumns } from "../rendering/view/TableColumns";
import { ScrapedJobModal } from "../DataModal/ScrapedJobModal";
import { ScrapedJobData, ScrapingFilterData } from "../../services/schemas/Services";
import { DataContextValue, JamData, useDataContext } from "../../contexts/DataContext";
import { useAuth } from "../../contexts/AuthContext";
import { ActionToggle } from "../rendering/form/ActionToggle";
import ScrapingFilterTable from "./ScrapingFilterTable";
import DismissExpiredModal from "./DismissExpiredModal";
import { useGlobalToast } from "../../hooks/useNotificationToast";
import { useAlert } from "../../contexts/AlertContext";
import { useProgressOverlay } from "../../contexts/useProgressOverlayContext";
import { ApiResponse, ApiResponsePromise } from "../../services/api/Base";
import { useViewport } from "../../contexts/ViewportContext";
import { scrapedJobApi } from "../../services/api/Services";
import { useTour } from "../../contexts/TourContext";

interface ScrapedJobTableProps extends DataTableProps {
	favouritesOnly?: boolean;
	dashboardMode?: boolean;
	endpoint?: string;
	queryParamsOverride?: Record<string, string>;
}

const ScrapedJobsTable: React.FC<ScrapedJobTableProps> = ({
	columns = [],
	title = undefined,
	onTotalCountChange,
	reloadTrigger,
	favouritesOnly = false,
	dashboardMode = false,
	endpoint,
	queryParamsOverride,
}: ScrapedJobTableProps): JSX.Element => {
	const isPreviewMode: boolean = !!endpoint;
	const { allowedContextMenuActions } = useTour();
	const dataContext: DataContextValue = useDataContext();
	const { updateEntity } = dataContext;
	const { currentUser, token } = useAuth();
	const { showDelete } = useAlert();
	const { showToastSuccess, showToastError } = useGlobalToast();
	const tableRef = useRef<DataTableHandle>(null);
	const [showFilters, setShowFilters] = useState<boolean>(false);
	const [showFavouriteFilters, setShowFavouriteFilters] = useState<boolean>(false);
	const [expiredJobs, setExpiredJobs] = useState<ScrapedJobData[]>([]);
	const [showDismissExpiredModal, setShowDismissExpiredModal] = useState<boolean>(false);
	const [showPastDeadline, setShowPastDeadline] = useState<boolean>(false);
	const [internalReloadTrigger, setInternalReloadTrigger] = useState<number>(0);
	const [locallyReadIds, setLocallyReadIds] = useState<Set<number>>(new Set());
	const filtersInitializedRef = useRef(false);
	const { showProgress, hideProgress } = useProgressOverlay();
	const { isMobile, isTablet } = useViewport();

	const handleDismissExpired = useCallback(async (): Promise<void> => {
		if (!token) return;
		showProgress("Loading expired alerts...");
		try {
			const response: ApiResponse<ScrapedJobData[]> = await scrapedJobApi.getExpired(token);
			if (response.data.length === 0) {
				showToastSuccess("No expired job alerts found.");
				return;
			}
			setExpiredJobs(response.data);
			setShowDismissExpiredModal(true);
		} catch {
			showToastError("Failed to load expired job alerts. Please try again.");
		} finally {
			hideProgress();
		}
	}, [showProgress, hideProgress, showToastSuccess, showToastError, token]);

	const handleConfirmDismissExpired = useCallback(
		async (ids: number[]): Promise<void> => {
			setShowDismissExpiredModal(false);
			showProgress("Deleting expired alerts…");
			try {
				await Promise.all(
					ids.map(
						(id: number): ApiResponsePromise<JamData> =>
							updateEntity("scrapedJob", id, { is_active: false })
					)
				);
				showToastSuccess(`${ids.length} expired job alert${ids.length !== 1 ? "s" : ""} dismissed.`);
				tableRef.current?.clearSelection();
				setInternalReloadTrigger((t: number): number => t + 1);
			} catch {
				showToastError("Failed to dismiss expired alerts. Please try again.");
			} finally {
				hideProgress();
			}
		},
		[updateEntity, showProgress, hideProgress, showToastSuccess, showToastError]
	);

	const handleBulkDismiss = useCallback(
		async (ids: number[], qualifier: string = ""): Promise<void> => {
			const noun = `${qualifier}job alert${ids.length !== 1 ? "s" : ""}`;
			const confirmed: boolean = await showDelete({
				title: "Delete Job Alerts",
				message: `Delete ${ids.length} ${noun}?`,
				confirmText: "Delete",
				cancelText: "Cancel",
			});
			if (confirmed) {
				showProgress("Dismissing alerts…");
				try {
					await Promise.all(
						ids.map(
							(id: number): ApiResponsePromise<JamData> =>
								updateEntity("scrapedJob", id, { is_active: false })
						)
					);
					showToastSuccess(`${ids.length} ${noun} dismissed.`);
					tableRef.current?.clearSelection();
					setInternalReloadTrigger((t: number): number => t + 1);
				} catch {
					showToastError("Failed to delete some alerts. Please try again.");
				} finally {
					hideProgress();
				}
			}
		},
		[updateEntity, showDelete, showToastSuccess, showToastError]
	);

	const handleDismissSeen = useCallback(async (): Promise<void> => {
		if (!token) return;
		showProgress("Loading seen alerts...");
		let ids: number[];
		try {
			ids = (await scrapedJobApi.getSeenIds(token)).data;
		} catch {
			showToastError("Failed to load seen job alerts. Please try again.");
			return;
		} finally {
			hideProgress();
		}
		if (ids.length === 0) {
			showToastSuccess("No seen job alerts found.");
			return;
		}
		await handleBulkDismiss(ids, "seen ");
	}, [handleBulkDismiss, showProgress, hideProgress, showToastSuccess, showToastError, token]);

	useEffect((): void => {
		if (!favouritesOnly) return;
		if (!filtersInitializedRef.current) {
			filtersInitializedRef.current = true;
			return;
		}
		setInternalReloadTrigger((t: number): number => t + 1);
	}, [dataContext.scrapingFavouriteFilters]);

	const queryParams = useMemo(
		() => ({
			show_past_deadline: showPastDeadline.toString(),
			...(favouritesOnly ? { favourites_only: "true" } : {}),
		}),
		[showPastDeadline, favouritesOnly]
	);
	let defaultColumns: TableColumn<ScrapedJobData>[] =
		columns.length > 0
			? (columns as TableColumn<ScrapedJobData>[])
			: [
					tableColumns.titleColumn<ScrapedJobData>(),
					tableColumns.scrapedCompanyColumn<ScrapedJobData>(),
					tableColumns.locationBadgeColumn<ScrapedJobData>(),
					tableColumns.salaryRangeColumn<ScrapedJobData>(),
					tableColumns.overallScore<ScrapedJobData>(),
					tableColumns.urlGenericColumn<ScrapedJobData>(),
					tableColumns.platformColumn<ScrapedJobData>(),
					tableColumns.scrapingStatusColumn<ScrapedJobData>(),
					tableColumns.createdAtColumn<ScrapedJobData>({ label: "Date Received" }),
				];

	if (isPreviewMode) {
		defaultColumns = defaultColumns.filter(
			(col: TableColumn<ScrapedJobData>): boolean => !["url", "status"].includes(col.key)
		);
	}
	if (dashboardMode && isTablet) {
		defaultColumns = defaultColumns.filter(
			(col: TableColumn<ScrapedJobData>): boolean => !["location", "url", "created_at"].includes(col.key)
		);
	}
	if (dashboardMode && isMobile) {
		defaultColumns = defaultColumns.filter(
			(col: TableColumn<ScrapedJobData>): boolean => !["company", "status"].includes(col.key)
		);
	}

	return (
		<>
			<DataTable<ScrapedJobData>
				ref={tableRef}
				title={title}
				entityType="scrapedJob"
				onTotalCountChange={onTotalCountChange}
				mode="import"
				columns={defaultColumns}
				initialSortConfig={{ key: "created_at", direction: "desc" }}
				Modal={ScrapedJobModal}
				endpoint={endpoint ?? "scraped-jobs"}
				modalSize="xl"
				showAdd={false}
				compact={isPreviewMode}
				showSearch={!isPreviewMode}
				smallSearch={dashboardMode}
				queryParams={queryParamsOverride ?? queryParams}
				menuItems={
					allowedContextMenuActions
						? (_item: ScrapedJobData): string[] =>
								["import", "delete"].filter((a: string): boolean =>
									allowedContextMenuActions.includes(a)
								)
						: undefined
				}
				enableColumnConfig={!dashboardMode && !isPreviewMode}
				defaultPageSize={isPreviewMode ? 10 : 20}
				pageSizeOptions={isPreviewMode ? [10, 20, 30] : [20, 30, 40, 50, 100]}
				reloadTrigger={(reloadTrigger ?? 0) + internalReloadTrigger}
				rowIndicator={(item: ScrapedJobData): boolean =>
					!!currentUser?.previous_login && item.created_at > currentUser.previous_login
				}
				rowReadIndicator={(item: ScrapedJobData): boolean =>
					!locallyReadIds.has(item.id) &&
					(!item.read_at || item.read_at < item.created_at || item.read_at < item.scrape_datetime)
				}
				onItemOpen={(item: ScrapedJobData): void => {
					if (!item.read_at || item.read_at < item.created_at || item.read_at < item.scrape_datetime) {
						setLocallyReadIds((prev: Set<number>): Set<number> => new Set([...prev, item.id]));
						updateEntity("scrapedJob", item.id, { read_at: new Date() }).then(null);
					}
				}}
				enableMultiSelect={!dashboardMode && !isPreviewMode}
				bulkActions={
					dashboardMode || isPreviewMode
						? []
						: [
								{
									id: "bulk-action-delete",
									label: (sel: number, total: number): string =>
										sel > 0 ? `Delete ${sel} Selected` : `Delete All ${total} Visible`,
									icon: "x-circle",
									variant: "outline-danger",
									onClick: (ids: number[]): Promise<void> => handleBulkDismiss(ids),
								},
								{ type: "divider" },
								{
									id: "bulk-action-delete-expired",
									label: "Delete All Expired",
									icon: "calendar-x",
									variant: "outline-danger",
									skipIdCollection: true,
									onClick: (): Promise<void> => handleDismissExpired(),
								},
								{
									id: "bulk-action-delete-seen",
									label: "Delete All Seen",
									icon: "eye",
									variant: "outline-danger",
									skipIdCollection: true,
									onClick: (): Promise<void> => handleDismissSeen(),
								},
							]
				}
				toolbarAddon={
					isPreviewMode ? undefined : (
						<div style={{ flex: 1, display: "flex", alignItems: "center", gap: "0.75rem", height: "100%" }}>
							{!favouritesOnly && !dashboardMode && (
								<Button
									style={{ height: "100%" }}
									variant="outline-primary"
									onClick={(): void => setShowFilters(true)}
									id={"scraping-filters-button"}
									title="Alert Filters"
								>
									{isMobile ? (
										<i className="bi bi-funnel-fill"></i>
									) : (
										<>
											Alert Filters (
											{
												dataContext.scrapingExclusionFilters.filter(
													(filter: ScrapingFilterData): boolean => filter.is_active
												).length
											}
											)
										</>
									)}
								</Button>
							)}
							{favouritesOnly && (
								<Button
									style={{ height: "100%", padding: "0.3rem" }}
									variant="outline-primary"
									onClick={(): void => setShowFavouriteFilters(true)}
									id={"favourite-filters-button"}
								>
									Favourite Filters (
									{
										dataContext.scrapingFavouriteFilters.filter(
											(filter: ScrapingFilterData): boolean => filter.is_active
										).length
									}
									)
								</Button>
							)}
						</div>
					)
				}
				filterSidebarExtra={
					<ActionToggle
						id="show-past-deadline-toggle"
						label="Show Expired jobs"
						checked={showPastDeadline}
						onChange={(): void => setShowPastDeadline((prev: boolean): boolean => !prev)}
					/>
				}
			/>
			<ScrapingFilterTable
				show={showFilters}
				onHide={(): void => {
					setShowFilters(false);
				}}
			/>
			<ScrapingFilterTable
				variant="favourite"
				show={showFavouriteFilters}
				onHide={(): void => {
					setShowFavouriteFilters(false);
				}}
			/>
			<DismissExpiredModal
				show={showDismissExpiredModal}
				jobs={expiredJobs}
				onConfirm={handleConfirmDismissExpired}
				onHide={(): void => setShowDismissExpiredModal(false)}
			/>
		</>
	);
};

export default ScrapedJobsTable;
